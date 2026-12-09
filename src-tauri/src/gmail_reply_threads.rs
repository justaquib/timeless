use std::collections::{HashMap, HashSet};

use reqwest::blocking::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::AppHandle;

use crate::gmail_auth::{oauth_client, refresh_access_token, response_json};

#[path = "gmail_reply_threads/attachments.rs"]
mod attachments;
use super::reply_body::{header_value, message_body};
use super::{
    GMAIL_API, GmailMessageMetadata, find_reply_messages, parse_mailbox_header, tracked_message_ids,
};
use attachments::{GmailReplyAttachment, collect_attachments};

const MAX_REFERENCES: usize = 20;

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct GmailReplyThread {
    pub(crate) id: String,
    pub(crate) subject: String,
    pub(crate) messages: Vec<GmailThreadMessage>,
    pub(crate) received_at: u64,
    pub(crate) reply_to_name: String,
    pub(crate) reply_to_email: String,
    pub(crate) reply_to_message_id: Option<String>,
    pub(crate) references: Vec<String>,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct GmailThreadMessage {
    pub(crate) id: String,
    pub(crate) message_id: Option<String>,
    pub(crate) from_name: String,
    pub(crate) from_email: String,
    pub(crate) subject: String,
    pub(crate) body: String,
    pub(crate) html_body: Option<String>,
    pub(crate) headers: Vec<GmailThreadHeader>,
    pub(crate) attachments: Vec<GmailReplyAttachment>,
    pub(crate) sent_at: u64,
    pub(crate) is_from_user: bool,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct GmailThreadHeader {
    pub(crate) name: String,
    pub(crate) value: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct GmailReplyFetchResult {
    pub(crate) threads: Vec<GmailReplyThread>,
    pub(crate) follow_up_statuses: HashMap<String, crate::gmail_reply_archive::FollowUpStatus>,
    pub(crate) cache_warning: Option<String>,
    pub(crate) refresh_needed: bool,
}

#[derive(Deserialize)]
struct GmailThread {
    messages: Vec<GmailMessageMetadata>,
}

struct ParsedThreadMessage {
    message: GmailThreadMessage,
    references: Vec<String>,
    attachment_data: Vec<crate::gmail_reply_archive::GmailReplyAttachmentBlob>,
}

pub(crate) fn get_gmail_reply_attachment_sync(
    app: &AppHandle,
    client_id: &str,
    client_secret: &str,
    account_email: &str,
    thread_id: &str,
    message_id: &str,
    attachment_id: &str,
) -> Result<Vec<u8>, String> {
    match crate::gmail_reply_archive::load_attachment(
        app,
        account_email,
        thread_id,
        message_id,
        attachment_id,
    ) {
        Ok(bytes) => Ok(bytes),
        Err(error) if error == "Saved Gmail attachment was not found." => {
            let access_token = refresh_access_token(app, client_id, client_secret)?;
            attachments::get_gmail_attachment(
                &oauth_client()?,
                &access_token,
                message_id,
                attachment_id,
            )
        }
        Err(error) => Err(error),
    }
}

pub(super) fn get_gmail_reply_threads_sync(
    app: &AppHandle,
    client_id: String,
    client_secret: String,
    account_email: String,
    sent_message_ids: Vec<String>,
    cache_scope: u64,
    earliest_sent_at: u64,
    force_refresh: bool,
) -> Result<GmailReplyFetchResult, String> {
    let tracked_ids = tracked_message_ids(sent_message_ids)?;
    if tracked_ids.is_empty() {
        return Ok(GmailReplyFetchResult {
            threads: Vec::new(),
            follow_up_statuses: HashMap::new(),
            cache_warning: None,
            refresh_needed: false,
        });
    }

    if !force_refresh
        && let Some((threads, refresh_needed)) = crate::gmail_reply_archive::load_cached_threads(
            app,
            &account_email,
            cache_scope,
            &tracked_ids.iter().cloned().collect::<Vec<_>>(),
        )?
    {
        return Ok(GmailReplyFetchResult {
            threads: threads
                .into_iter()
                .map(serde_json::from_value)
                .collect::<Result<Vec<_>, _>>()
                .map_err(|error| format!("Saved Gmail conversation is invalid: {error}"))?,
            follow_up_statuses: crate::gmail_reply_archive::load_follow_up_statuses(
                app,
                &account_email,
            )?,
            cache_warning: None,
            refresh_needed,
        });
    }

    let access_token = refresh_access_token(app, &client_id, &client_secret)?;
    let client = oauth_client()?;
    let matches = find_reply_messages(
        &client,
        &access_token,
        &tracked_ids,
        earliest_sent_at,
        false,
    )?;
    let mut latest_reply_by_thread = HashMap::new();
    for matched in matches {
        latest_reply_by_thread
            .entry(matched.thread_id)
            .and_modify(|received_at: &mut u64| {
                *received_at = (*received_at).max(matched.received_at)
            })
            .or_insert(matched.received_at);
    }

    let mut threads = Vec::with_capacity(latest_reply_by_thread.len());
    let mut attachment_data = Vec::new();
    for (thread_id, received_at) in latest_reply_by_thread {
        let thread = get_gmail_thread(&client, &access_token, &thread_id)?;
        let saved_attachment_ids =
            crate::gmail_reply_archive::saved_attachment_ids(app, &account_email, &thread_id)?;
        if let Some((thread, attachments)) = parse_gmail_thread(
            &client,
            &access_token,
            &thread_id,
            &saved_attachment_ids,
            received_at,
            thread,
        )? {
            if thread
                .messages
                .last()
                .is_some_and(|message| message.is_from_user)
            {
                crate::gmail_reply_archive::clear_pending_status_if_handled(
                    app,
                    &account_email,
                    &thread.id,
                )?;
            }
            threads.push(thread);
            attachment_data.extend(attachments);
        }
    }
    threads.sort_by(|left, right| right.received_at.cmp(&left.received_at));
    let stored_threads = threads
        .iter()
        .map(serde_json::to_value)
        .collect::<Result<Vec<Value>, _>>()
        .map_err(|error| format!("Could not serialize Gmail conversations: {error}"))?;
    let cache_warning = match crate::gmail_reply_archive::save_threads(
        app,
        &account_email,
        cache_scope,
        &tracked_ids.iter().cloned().collect::<Vec<_>>(),
        &stored_threads,
        &attachment_data,
    ) {
        Ok(true) => None,
        Ok(false) => Some(
            "The 5 GB saved-mail limit was reached. These replies are visible now but were not saved; clear saved mail to make room."
                .to_string(),
        ),
        Err(error) => Some(format!("Replies loaded, but could not be saved locally: {error}")),
    };
    Ok(GmailReplyFetchResult {
        threads,
        follow_up_statuses: crate::gmail_reply_archive::load_follow_up_statuses(
            app,
            &account_email,
        )?,
        cache_warning,
        refresh_needed: false,
    })
}

fn get_gmail_thread(
    client: &Client,
    access_token: &str,
    thread_id: &str,
) -> Result<GmailThread, String> {
    let response = client
        .get(format!("{GMAIL_API}/threads/{thread_id}"))
        .bearer_auth(access_token)
        .query(&[("format", "full")])
        .send()
        .map_err(|error| format!("Could not read Gmail conversation: {error}"))?;
    response_json(response)
}

fn parse_gmail_thread(
    client: &Client,
    access_token: &str,
    thread_id: &str,
    saved_attachment_ids: &HashSet<(String, String)>,
    received_at: u64,
    thread: GmailThread,
) -> Result<
    Option<(
        GmailReplyThread,
        Vec<crate::gmail_reply_archive::GmailReplyAttachmentBlob>,
    )>,
    String,
> {
    let mut messages = thread
        .messages
        .into_iter()
        .map(|message| {
            parse_thread_message(
                client,
                access_token,
                thread_id,
                saved_attachment_ids,
                message,
            )
        })
        .collect::<Result<Vec<_>, _>>()?;
    messages.sort_by_key(|parsed| parsed.message.sent_at);

    let Some(latest_reply) = messages
        .iter()
        .rev()
        .find(|parsed| !parsed.message.is_from_user)
    else {
        return Ok(None);
    };
    let reply_to_name = latest_reply.message.from_name.clone();
    let reply_to_email = latest_reply.message.from_email.clone();
    let subject = messages
        .iter()
        .find(|parsed| !parsed.message.subject.is_empty())
        .map(|parsed| parsed.message.subject.clone())
        .unwrap_or_default();
    let reply_to_message_id = messages
        .iter()
        .rev()
        .find_map(|parsed| parsed.message.message_id.clone());
    let references = collect_references(&messages);
    let attachment_data = messages
        .iter_mut()
        .flat_map(|parsed| std::mem::take(&mut parsed.attachment_data))
        .collect();
    let messages = messages.into_iter().map(|parsed| parsed.message).collect();

    Ok(Some((
        GmailReplyThread {
            id: thread_id.to_string(),
            subject,
            messages,
            received_at,
            reply_to_name,
            reply_to_email,
            reply_to_message_id,
            references,
        },
        attachment_data,
    )))
}

fn parse_thread_message(
    client: &Client,
    access_token: &str,
    thread_id: &str,
    saved_attachment_ids: &HashSet<(String, String)>,
    message: GmailMessageMetadata,
) -> Result<ParsedThreadMessage, String> {
    let sent_at = message
        .internal_date
        .parse::<u64>()
        .map_err(|error| format!("Gmail returned an invalid conversation date: {error}"))?;
    let payload = message
        .payload
        .ok_or_else(|| format!("Gmail returned no message content for {}.", message.id))?;
    let (from_name, from_email) = header_value(&payload.headers, "From")
        .and_then(parse_mailbox_header)
        .ok_or_else(|| format!("Gmail returned an invalid sender for {}.", message.id))?;
    let message_id = header_value(&payload.headers, "Message-ID").map(str::to_string);
    let mut references = header_value(&payload.headers, "References")
        .into_iter()
        .flat_map(str::split_whitespace)
        .map(str::to_string)
        .collect::<Vec<_>>();
    if let Some(message_id) = message_id.as_ref() {
        references.push(message_id.clone());
    }
    let mut attachment_data = Vec::new();
    let attachments = collect_attachments(
        client,
        access_token,
        thread_id,
        &message.id,
        &payload,
        saved_attachment_ids,
        &mut attachment_data,
    )?;

    Ok(ParsedThreadMessage {
        message: GmailThreadMessage {
            id: message.id,
            message_id,
            from_name,
            from_email,
            subject: header_value(&payload.headers, "Subject")
                .unwrap_or_default()
                .to_string(),
            body: message_body(&payload)?,
            html_body: super::reply_body::message_html_body(&payload)?,
            headers: payload
                .headers
                .iter()
                .map(|header| GmailThreadHeader {
                    name: header.name.clone(),
                    value: header.value.clone(),
                })
                .collect(),
            attachments,
            sent_at,
            is_from_user: message.label_ids.iter().any(|label| label == "SENT"),
        },
        references,
        attachment_data,
    })
}

fn collect_references(messages: &[ParsedThreadMessage]) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut references = Vec::new();
    for reference in messages.iter().flat_map(|message| &message.references) {
        let normalized = reference
            .trim()
            .trim_matches(|character| character == '<' || character == '>')
            .to_ascii_lowercase();
        if !normalized.is_empty() && seen.insert(normalized) {
            references.push(reference.clone());
        }
    }
    if references.len() > MAX_REFERENCES {
        references.drain(..references.len() - MAX_REFERENCES);
    }
    references
}
