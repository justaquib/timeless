use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::Duration;

use base64::Engine;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, State};

use crate::{load_scheduler_smtp, read_scheduler_attachment, MAX_ATTACHMENTS};

const API_KEY_SECRET: &str = "scheduler-api-key";
const API_URL_SECRET: &str = "scheduler-api-url";
const HTTP_TIMEOUT: Duration = Duration::from_secs(20);
const MAX_SCHEDULE_RECIPIENTS: usize = 100;

#[derive(Clone)]
pub struct SchedulerSettings {
    pub url: String,
    pub api_key: String,
}

pub struct SchedulerState {
    pub(crate) stop: Mutex<Option<Arc<AtomicBool>>>,
    pub(crate) handle: Mutex<Option<JoinHandle<()>>>,
}

impl Default for SchedulerState {
    fn default() -> Self {
        Self {
            stop: Mutex::new(None),
            handle: Mutex::new(None),
        }
    }
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeliveryStatus {
    pub recipient_index: u32,
    pub email: String,
    pub status: String,
    pub message_id: Option<String>,
    pub error: Option<String>,
    pub attempts: u32,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScheduledJob {
    pub id: String,
    pub status: String,
    pub scheduled_at: i64,
    pub created_at: i64,
    pub sent_at: Option<i64>,
    pub last_error: Option<String>,
    pub deliveries: Vec<DeliveryStatus>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScheduleInput {
    pub recipients: Vec<RecipientInput>,
    #[serde(default)]
    pub cc: Vec<String>,
    #[serde(default)]
    pub bcc: Vec<String>,
    pub subject: String,
    pub body: String,
    pub attachments: Vec<AttachmentInput>,
    pub scheduled_at: String,
    pub daily_limit: u32,
    #[serde(default)]
    pub idempotency_key: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecipientInput {
    pub name: String,
    pub email: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AttachmentInput {
    pub id: String,
    pub name: String,
    pub content_type: String,
    pub size: u64,
}

pub fn load_settings(app: &AppHandle) -> Result<SchedulerSettings, String> {
    let url = crate::database::read_secret(app, API_URL_SECRET)?
        .ok_or("Scheduler is not configured.")?;
    let api_key = crate::database::read_secret(app, API_KEY_SECRET)?
        .ok_or("Scheduler is not configured.")?;
    Ok(SchedulerSettings {
        url: normalize_url(&url)?,
        api_key,
    })
}

fn normalize_url(raw: &str) -> Result<String, String> {
    let url = raw.trim().trim_end_matches('/');
    if let Some(rest) = url.strip_prefix("https://") {
        if !rest.is_empty() {
            return Ok(url.to_string());
        }
    }
    if let Some(rest) = url.strip_prefix("http://") {
        let host = rest.split(|c| c == '/' || c == ':').next().unwrap_or("");
        if host.eq_ignore_ascii_case("localhost") || host == "127.0.0.1" || host == "::1" {
            return Ok(url.to_string());
        }
    }
    Err("Use an HTTPS URL for the scheduler service. Local HTTP is allowed only on localhost.".into())
}

fn client() -> &'static reqwest::blocking::Client {
    static CLIENT: std::sync::OnceLock<reqwest::blocking::Client> = std::sync::OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::blocking::Client::builder()
            .timeout(HTTP_TIMEOUT)
            .build()
            .expect("valid scheduler HTTP client configuration")
    })
}

fn read_response<T: DeserializeOwned>(response: reqwest::blocking::Response) -> Result<T, String> {
    let status = response.status();
    let body = response
        .text()
        .map_err(|error| format!("Could not read the scheduler response: {error}"))?;
    if !status.is_success() {
        return Err(api_error(status.as_u16(), &body));
    }
    serde_json::from_str(&body).map_err(|error| format!("Invalid scheduler response: {error}"))
}

fn api_error(status: u16, body: &str) -> String {
    let message = serde_json::from_str::<Value>(body)
        .ok()
        .and_then(|value| value.get("error").and_then(Value::as_str).map(str::to_string))
        .filter(|message| !message.is_empty())
        .unwrap_or_else(|| body.trim().to_string());
    if message.is_empty() {
        format!("Scheduler request failed ({status}).")
    } else {
        format!("Scheduler request failed ({status}): {message}")
    }
}

pub fn fetch_jobs(settings: &SchedulerSettings) -> Result<Vec<ScheduledJob>, String> {
    let response = client()
        .get(format!("{}/api/v1/schedules", settings.url))
        .header("x-api-key", &settings.api_key)
        .send()
        .map_err(|error| format!("Could not reach the scheduler: {error}"))?;
    read_response(response)
}

fn check_health(settings: &SchedulerSettings) -> Result<(), String> {
    let response = client()
        .get(format!("{}/api/v1/health", settings.url))
        .send()
        .map_err(|error| format!("Could not reach the scheduler: {error}"))?;
    let status = response.status();
    let body = response
        .text()
        .map_err(|error| format!("Could not read the scheduler response: {error}"))?;
    if status == reqwest::StatusCode::OK {
        let healthy = serde_json::from_str::<Value>(&body)
            .ok()
            .and_then(|value| value.get("ok").and_then(Value::as_bool))
            .unwrap_or(false);
        if healthy {
            return Ok(());
        }
    }
    Err(api_error(status.as_u16(), &body))
}

fn new_idempotency_key() -> String {
    rand::random::<[u8; 16]>()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

fn read_attachments(app: &AppHandle, attachments: &[AttachmentInput]) -> Result<Vec<Value>, String> {
    if attachments.len() > MAX_ATTACHMENTS {
        return Err("Attach up to 10 files.".into());
    }
    let mut reads = Vec::with_capacity(attachments.len());
    for attachment in attachments {
        let bytes = read_scheduler_attachment(app, &attachment.id, attachment.size)?;
        reads.push(json!({
            "name": attachment.name,
            "contentType": attachment.content_type,
            "size": bytes.len(),
            "data": base64::engine::general_purpose::STANDARD.encode(&bytes),
        }));
    }
    Ok(reads)
}

fn validate_input(input: &ScheduleInput) -> Result<(), String> {
    if input.recipients.is_empty() || input.recipients.len() > MAX_SCHEDULE_RECIPIENTS {
        return Err("Add between 1 and 100 recipients before scheduling.".into());
    }
    if input.subject.trim().is_empty() {
        return Err("Add a subject before scheduling.".into());
    }
    if input.body.trim().is_empty() {
        return Err("Add a message before scheduling.".into());
    }
    if input.attachments.len() > MAX_ATTACHMENTS {
        return Err("Attach up to 10 files.".into());
    }
    if input.scheduled_at.trim().is_empty() {
        return Err("Choose a send time before scheduling.".into());
    }
    if input.daily_limit == 0 {
        return Err("Daily limit is invalid.".into());
    }
    for recipient in &input.recipients {
        if !recipient.email.contains('@') || recipient.email.trim() != recipient.email {
            return Err("One of the recipient email addresses is invalid.".into());
        }
    }
    Ok(())
}

#[tauri::command]
pub fn scheduler_configure(
    app: AppHandle,
    state: State<'_, SchedulerState>,
    url: String,
    api_key: String,
) -> Result<bool, String> {
    let url = normalize_url(&url)?;
    let api_key = api_key.trim();
    if api_key.len() < 16 {
        return Err("Enter the scheduler API key.".into());
    }
    let settings = SchedulerSettings {
        url: url.clone(),
        api_key: api_key.to_string(),
    };
    check_health(&settings)?;
    crate::database::write_secret(&app, API_URL_SECRET, &url)?;
    crate::database::write_secret(&app, API_KEY_SECRET, api_key)?;
    crate::scheduler_ws::spawn_subscriber(app.clone(), settings, &state);
    Ok(true)
}

#[tauri::command]
pub fn scheduler_schedule(
    app: AppHandle,
    payload: ScheduleInput,
) -> Result<ScheduledJob, String> {
    let settings = load_settings(&app)?;
    validate_input(&payload)?;
    let smtp = load_scheduler_smtp(&app)?;
    let attachments = read_attachments(&app, &payload.attachments)?;
    let idempotency_key = if payload.idempotency_key.trim().is_empty() {
        new_idempotency_key()
    } else {
        payload.idempotency_key.trim().to_string()
    };
    let body = json!({
        "recipients": payload.recipients.iter().map(|recipient| json!({
            "name": recipient.name,
            "email": recipient.email,
        })).collect::<Vec<_>>(),
        "cc": payload.cc,
        "bcc": payload.bcc,
        "subject": payload.subject,
        "body": payload.body,
        "attachments": attachments,
        "scheduledAt": payload.scheduled_at,
        "from": { "name": smtp.from_name, "email": smtp.from_email },
        "smtp": {
            "host": smtp.host,
            "port": smtp.port,
            "security": smtp.security,
            "username": smtp.username,
            "password": smtp.password,
        },
        "dailyLimit": payload.daily_limit,
    });
    let response = client()
        .post(format!("{}/api/v1/schedules", settings.url))
        .header("x-api-key", &settings.api_key)
        .header("idempotency-key", &idempotency_key)
        .header("content-type", "application/json")
        .body(body.to_string())
        .send()
        .map_err(|error| format!("Could not reach the scheduler: {error}"))?;
    read_response(response)
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SchedulerConfigView {
    pub configured: bool,
    pub url: String,
}

#[tauri::command]
pub fn scheduler_config(app: AppHandle) -> Result<SchedulerConfigView, String> {
    let url = crate::database::read_secret(&app, API_URL_SECRET)?.unwrap_or_default();
    let configured = !url.is_empty()
        && crate::database::read_secret(&app, API_KEY_SECRET)?.is_some();
    Ok(SchedulerConfigView {
        configured,
        url,
    })
}

#[tauri::command]
pub fn scheduler_configured(app: AppHandle) -> bool {
    crate::database::read_secret(&app, API_URL_SECRET)
        .ok()
        .flatten()
        .is_some()
        && crate::database::read_secret(&app, API_KEY_SECRET)
            .ok()
            .flatten()
            .is_some()
}

#[tauri::command]
pub fn scheduler_cancel(app: AppHandle, id: String) -> Result<bool, String> {
    let settings = load_settings(&app)?;
    if id.is_empty() || !id.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_') {
        return Err("Invalid schedule id.".into());
    }
    let response = client()
        .delete(format!("{}/api/v1/schedules/{id}", settings.url))
        .header("x-api-key", &settings.api_key)
        .send()
        .map_err(|error| format!("Could not reach the scheduler: {error}"))?;
    let status = response.status();
    if status == reqwest::StatusCode::NO_CONTENT {
        return Ok(true);
    }
    let body = response
        .text()
        .map_err(|error| format!("Could not read the scheduler response: {error}"))?;
    Err(api_error(status.as_u16(), &body))
}

#[tauri::command]
pub fn scheduler_statuses(app: AppHandle) -> Result<Vec<ScheduledJob>, String> {
    let settings = load_settings(&app)?;
    fetch_jobs(&settings)
}

#[tauri::command]
pub fn scheduler_status(app: AppHandle, id: String) -> Result<ScheduledJob, String> {
    let settings = load_settings(&app)?;
    if id.is_empty() || !id.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_') {
        return Err("Invalid schedule id.".into());
    }
    let response = client()
        .get(format!("{}/api/v1/schedules/{id}", settings.url))
        .header("x-api-key", &settings.api_key)
        .send()
        .map_err(|error| format!("Could not reach the scheduler: {error}"))?;
    read_response(response)
}