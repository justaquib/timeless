use std::collections::HashSet;

use reqwest::blocking::Client;
use serde::Deserialize;
use tauri::AppHandle;

#[path = "gmail_reply_body.rs"]
mod reply_body;
#[path = "gmail_reply_search.rs"]
mod reply_search;
#[path = "gmail_reply_status.rs"]
pub(crate) mod reply_status;
#[path = "gmail_reply_threads.rs"]
mod reply_threads;

use crate::database::{SentMailRecord, merge_sent_records};
use crate::gmail_auth::{oauth_client, refresh_access_token, response_json};
pub(crate) use reply_search::find_reply_messages;

const GMAIL_API: &str = "https://gmail.googleapis.com/gmail/v1/users/me";
const MAX_TRACKED_SENT_MESSAGES: usize = 5_000;
const MAX_SENT_MESSAGES_TO_SCAN: usize = 5_000;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GmailMessagePage {
    messages: Option<Vec<GmailMessageRef>>,
    next_page_token: Option<String>,
}

#[derive(Deserialize)]
struct GmailMessageRef {
    id: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GmailMessageMetadata {
    id: String,
    internal_date: String,
    #[serde(default)]
    thread_id: String,
    #[serde(default)]
    label_ids: Vec<String>,
    payload: Option<GmailPayload>,
}

use reply_body::{GmailPayload, header_value};

#[tauri::command]
pub(crate) async fn get_gmail_reply_count(
    app: AppHandle,
    client_id: String,
    client_secret: String,
    sent_message_ids: Vec<String>,
    day_start: u64,
) -> Result<usize, String> {
    tauri::async_runtime::spawn_blocking(move || {
        get_gmail_reply_count_sync(&app, client_id, client_secret, sent_message_ids, day_start)
    })
    .await
    .map_err(|error| format!("Gmail reply lookup task failed: {error}"))?
}

#[tauri::command]
pub(crate) async fn get_gmail_replies(
    app: AppHandle,
    client_id: String,
    client_secret: String,
    account_email: String,
    sent_message_ids: Vec<String>,
    cache_scope: u64,
    earliest_sent_at: u64,
    force_refresh: bool,
) -> Result<reply_threads::GmailReplyFetchResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        reply_threads::get_gmail_reply_threads_sync(
            &app,
            client_id,
            client_secret,
            account_email,
            sent_message_ids,
            cache_scope,
            earliest_sent_at,
            force_refresh,
        )
    })
    .await
    .map_err(|error| format!("Gmail reply lookup task failed: {error}"))?
}

#[tauri::command]
pub(crate) async fn get_gmail_reply_attachment(
    app: AppHandle,
    client_id: String,
    client_secret: String,
    account_email: String,
    thread_id: String,
    message_id: String,
    attachment_id: String,
) -> Result<Vec<u8>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        reply_threads::get_gmail_reply_attachment_sync(
            &app,
            &client_id,
            &client_secret,
            &account_email,
            &thread_id,
            &message_id,
            &attachment_id,
        )
    })
    .await
    .map_err(|error| format!("Gmail attachment lookup task failed: {error}"))?
}

#[tauri::command]
pub(crate) async fn clear_saved_gmail_mail(
    app: AppHandle,
    account_email: String,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        crate::gmail_reply_archive::clear_archive(&app, &account_email)
    })
    .await
    .map_err(|error| format!("Gmail archive cleanup task failed: {error}"))?
}

#[tauri::command]
pub(crate) async fn recover_gmail_sent_mail(
    app: tauri::AppHandle,
    client_id: String,
    client_secret: String,
    from_email: String,
) -> Result<usize, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !from_email.contains('@')
            || from_email
                .chars()
                .any(|character| character.is_whitespace() || matches!(character, '<' | '>'))
        {
            return Err("Configure a valid Gmail sender address before recovery.".into());
        }
        let access_token = refresh_access_token(&app, &client_id, &client_secret)?;
        let records =
            find_timeless_sent_messages(&oauth_client()?, &access_token, from_email.trim())?;
        let records = records
            .into_iter()
            .map(SentMailRecord::into_value)
            .collect::<Vec<_>>();
        let (_, added) = merge_sent_records(&app, &records)?;
        Ok(added)
    })
    .await
    .map_err(|error| format!("Gmail sent-mail recovery task failed: {error}"))?
}

fn get_gmail_reply_count_sync(
    app: &AppHandle,
    client_id: String,
    client_secret: String,
    sent_message_ids: Vec<String>,
    day_start: u64,
) -> Result<usize, String> {
    let tracked_ids = tracked_message_ids(sent_message_ids)?;
    if tracked_ids.is_empty() {
        return Ok(0);
    }

    let access_token = refresh_access_token(app, &client_id, &client_secret)?;
    find_reply_messages(
        &oauth_client()?,
        &access_token,
        &tracked_ids,
        day_start,
        true,
    )
    .map(|messages| {
        messages
            .iter()
            .filter(|message| message.received_at >= day_start.saturating_mul(1_000))
            .count()
    })
}

fn tracked_message_ids(sent_message_ids: Vec<String>) -> Result<HashSet<String>, String> {
    if sent_message_ids.len() > MAX_TRACKED_SENT_MESSAGES {
        return Err("Sent-mail history is too large to check for Gmail replies.".into());
    }
    Ok(sent_message_ids
        .iter()
        .map(|message_id| normalize_message_id(message_id))
        .filter(|message_id| !message_id.is_empty())
        .collect())
}

fn find_timeless_sent_messages(
    client: &Client,
    access_token: &str,
    from_email: &str,
) -> Result<Vec<SentMailRecord>, String> {
    let query = format!("in:sent newer_than:30d from:{from_email}");
    let mut page_token: Option<String> = None;
    let mut scanned = 0;
    let mut records = Vec::new();

    while scanned < MAX_SENT_MESSAGES_TO_SCAN {
        let mut request = client
            .get(format!("{GMAIL_API}/messages"))
            .bearer_auth(access_token)
            .query(&[("q", query.as_str()), ("maxResults", "100")]);
        if let Some(token) = page_token.as_deref() {
            request = request.query(&[("pageToken", token)]);
        }
        let response = request
            .send()
            .map_err(|error| format!("Could not list Gmail sent messages: {error}"))?;
        let page: GmailMessagePage = response_json(response)?;
        let messages = page.messages.unwrap_or_default();
        if messages.is_empty() {
            break;
        }

        for message in messages {
            if scanned == MAX_SENT_MESSAGES_TO_SCAN {
                break;
            }
            scanned += 1;
            let metadata = get_gmail_message(client, access_token, &message.id, "metadata")?;
            let Some(payload) = metadata.payload else {
                continue;
            };
            let headers = payload.headers;
            let Some(message_id) = header_value(&headers, "Message-ID") else {
                continue;
            };
            if !is_timeless_message_id(message_id) {
                continue;
            }
            let Some((recipient_name, recipient_email)) =
                header_value(&headers, "To").and_then(parse_mailbox_header)
            else {
                continue;
            };
            let from_email = header_value(&headers, "From")
                .and_then(parse_mailbox_header)
                .map(|(_, email)| email)
                .unwrap_or_else(|| from_email.to_string());
            let sent_at = metadata
                .internal_date
                .parse::<u64>()
                .map_err(|error| format!("Gmail returned an invalid sent date: {error}"))?;
            records.push(SentMailRecord {
                message_id: message_id.to_string(),
                from_email,
                recipient_email,
                recipient_name,
                subject: header_value(&headers, "Subject")
                    .unwrap_or_default()
                    .to_string(),
                sent_at,
            });
        }

        match page.next_page_token {
            Some(token) => page_token = Some(token),
            None => break,
        }
    }

    Ok(records)
}

fn get_gmail_message(
    client: &Client,
    access_token: &str,
    message_id: &str,
    format: &str,
) -> Result<GmailMessageMetadata, String> {
    let mut request = client
        .get(format!("{GMAIL_API}/messages/{message_id}"))
        .bearer_auth(access_token)
        .query(&[("format", format)]);
    if format == "metadata" {
        request = request.query(&[
            ("metadataHeaders", "Message-ID"),
            ("metadataHeaders", "To"),
            ("metadataHeaders", "From"),
            ("metadataHeaders", "Subject"),
            ("metadataHeaders", "In-Reply-To"),
            ("metadataHeaders", "References"),
        ]);
    }
    let response = request
        .send()
        .map_err(|error| format!("Could not read Gmail reply metadata: {error}"))?;
    response_json(response)
}

fn parse_mailbox_header(value: &str) -> Option<(String, String)> {
    let (name, email) = match (value.rfind('<'), value.rfind('>')) {
        (Some(start), Some(end)) if start < end => (
            value[..start].trim().trim_matches('"').to_string(),
            value[start + 1..end].trim().to_string(),
        ),
        _ => (String::new(), value.trim().to_string()),
    };
    email.contains('@').then_some((name, email))
}

fn is_timeless_message_id(message_id: &str) -> bool {
    message_id
        .trim()
        .trim_matches(|character| character == '<' || character == '>')
        .to_ascii_lowercase()
        .starts_with("timeless-")
}

fn normalize_message_id(message_id: &str) -> String {
    message_id
        .trim()
        .trim_matches(|character| character == '<' || character == '>')
        .to_ascii_lowercase()
}

fn referenced_ids(header_value: &str) -> Vec<String> {
    header_value
        .split_whitespace()
        .map(normalize_message_id)
        .filter(|message_id| !message_id.is_empty())
        .collect()
}

#[cfg(test)]
#[path = "gmail_replies_tests.rs"]
mod tests;
