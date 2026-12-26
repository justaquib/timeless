use serde::Deserialize;
use tauri::AppHandle;

use crate::ai::settings::{AiSettings, AiSettingsInput, PublicAiSettings};
use crate::database;

const AI_SECRET_NAME: &str = "ai-customization";

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AiCustomizeRequest {
    pub(crate) job_description: String,
    pub(crate) additional_notes: String,
    pub(crate) context: AiCustomizeContext,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AiCustomizeContext {
    recipient_name: String,
    recipient_email: String,
    subject: String,
    body: String,
}

fn read_settings(app: &AppHandle) -> Result<Option<AiSettings>, String> {
    match database::read_secret(app, AI_SECRET_NAME)? {
        Some(raw) => serde_json::from_str(&raw)
            .map(Some)
            .map_err(|error| format!("Could not read AI settings: {error}")),
        None => Ok(None),
    }
}

fn write_settings(app: &AppHandle, settings: &AiSettings) -> Result<(), String> {
    let raw = serde_json::to_string(settings)
        .map_err(|error| format!("Could not serialize AI settings: {error}"))?;
    database::write_secret(app, AI_SECRET_NAME, &raw)
}

pub(crate) fn clean_body(body: &str) -> String {
    let mut body = body.trim();
    if body.starts_with("```") {
        body = body.trim_start_matches("```").trim();
        if let Some(end) = body.find("```") {
            body = body.get(..end).unwrap_or(body).trim();
        }
    }
    body.lines()
        .skip_while(|line| line.trim_start().to_lowercase().starts_with("subject:"))
        .collect::<Vec<_>>()
        .join("\n")
        .trim()
        .to_string()
}

fn build_prompt(request: &AiCustomizeRequest) -> String {
    format!(
        "You are an expert email writer. Rewrite the email body so it is tailored to the job description.\n\n\
        Job description:\n{}\n\n\
        Current draft:\n{}\n\n\
        Recipient: {} <{}>\n\n\
        Subject (context only):\n{}\n\n\
        Additional notes:\n{}\n\n\
        Requirements:\n\
        - Keep the email concise, natural, and professional.\n\
        - Reference the role, company, and key requirements from the job description where they genuinely fit.\n\
        - Use the current draft for the sender's background and tone. Do not invent credentials, experience, or claims.\n\
        - Preserve the placeholders {{name}} and {{email}} so the body can be personalized for each recipient.\n\
        - Do not include the job description verbatim.\n\
        - Return only the email body. Do not include a subject line, headings, or explanations.",
        request.job_description.trim(),
        request.context.body.trim(),
        request.context.recipient_name.trim(),
        request.context.recipient_email.trim(),
        request.context.subject.trim(),
        request.additional_notes.trim(),
    )
}

fn customize_mail_body_sync(
    app: AppHandle,
    request: AiCustomizeRequest,
) -> Result<String, String> {
    let settings = read_settings(&app)?.ok_or_else(|| {
        "AI is not configured. Open Settings and choose a provider.".to_string()
    })?;
    if request.job_description.trim().is_empty() {
        return Err("Paste a job description first.".to_string());
    }
    if settings.primary_model.trim().is_empty() {
        return Err("Enter a model name for your AI provider.".to_string());
    }
    if settings.api_key_required() && settings.api_key.trim().is_empty() {
        return Err(format!("{} requires an API key. Add it in Settings.", settings.provider));
    }

    let prompt = build_prompt(&request);
    match crate::ai::providers::generate_body(&settings, &prompt) {
        Ok(body) => Ok(body),
        Err(primary_error) => {
            if crate::ai::providers::is_auth_error(&primary_error) {
                return Err(primary_error);
            }
            let fallback_model = settings.fallback_model.trim();
            if fallback_model.is_empty()
                || fallback_model == settings.primary_model.trim()
            {
                return Err(format!(
                    "AI customization failed: {primary_error}"
                ));
            }
            let fallback_settings = AiSettings {
                provider: settings.provider.clone(),
                api_key: settings.api_key.clone(),
                base_url: settings.base_url.clone(),
                primary_model: fallback_model.to_string(),
                fallback_model: String::new(),
            };
            match crate::ai::providers::generate_body(&fallback_settings, &prompt) {
                Ok(body) => Ok(body),
                Err(fallback_error) => Err(format!(
                    "AI customization failed with both models. Primary: {primary_error}. Fallback: {fallback_error}"
                )),
            }
        }
    }
}

#[tauri::command]
pub(crate) fn get_ai_settings(app: AppHandle) -> Result<PublicAiSettings, String> {
    Ok(read_settings(&app)?
        .as_ref()
        .map(PublicAiSettings::from)
        .unwrap_or_else(|| PublicAiSettings::from(&AiSettings::default())))
}

#[tauri::command]
pub(crate) fn save_ai_settings(
    app: AppHandle,
    settings: AiSettingsInput,
) -> Result<PublicAiSettings, String> {
    let mut stored = read_settings(&app)?.unwrap_or_default();

    if !settings.provider.trim().is_empty() {
        stored.provider = settings.provider.trim().to_string();
    }
    if !settings.api_key.trim().is_empty() {
        stored.api_key = settings.api_key.trim().to_string();
    }
    if !settings.base_url.trim().is_empty() {
        stored.base_url = settings.base_url.trim().to_string();
    }
    if !settings.primary_model.trim().is_empty() {
        stored.primary_model = settings.primary_model.trim().to_string();
    }
    if !settings.fallback_model.trim().is_empty() {
        stored.fallback_model = settings.fallback_model.trim().to_string();
    }

    if stored.primary_model.trim().is_empty() {
        let (primary, fallback) = stored.default_models();
        stored.primary_model = primary;
        stored.fallback_model = fallback;
    }
    if stored.base_url.trim().is_empty() {
        stored.base_url = stored.base_url();
    }
    if stored.api_key_required() && stored.api_key.trim().is_empty() {
        return Err(format!("{} requires an API key.", stored.provider));
    }

    write_settings(&app, &stored)?;
    Ok(PublicAiSettings::from(&stored))
}

#[tauri::command]
pub(crate) async fn customize_mail_body(
    app: AppHandle,
    request: AiCustomizeRequest,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || customize_mail_body_sync(app, request))
        .await
        .map_err(|error| format!("AI customization task failed: {error}"))?
}
