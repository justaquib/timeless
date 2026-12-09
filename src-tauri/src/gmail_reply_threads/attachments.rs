use base64::{Engine as _, engine::general_purpose::URL_SAFE};
use reqwest::blocking::Client;
use serde::{Deserialize, Serialize};

use super::super::reply_body::GmailPayload;

#[derive(Deserialize)]
struct GmailAttachmentResponse {
    data: String,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct GmailReplyAttachment {
    pub(crate) id: String,
    pub(crate) name: String,
    pub(crate) content_type: String,
    pub(crate) size: u64,
}

pub(super) fn collect_attachments(
    client: &Client,
    access_token: &str,
    thread_id: &str,
    message_id: &str,
    payload: &GmailPayload,
    saved_attachment_ids: &std::collections::HashSet<(String, String)>,
    stored: &mut Vec<crate::gmail_reply_archive::GmailReplyAttachmentBlob>,
) -> Result<Vec<GmailReplyAttachment>, String> {
    let mut attachments = Vec::new();
    for part in &payload.parts {
        let name = part.filename.as_deref().unwrap_or("").trim();
        let body = part.body.as_ref();
        let attachment_id = body.and_then(|body| body.attachment_id.as_deref());
        if !name.is_empty() || attachment_id.is_some() {
            let id = attachment_id
                .or(part.part_id.as_deref())
                .ok_or_else(|| format!("Gmail attachment in message {message_id} has no ID."))?
                .to_string();
            let already_saved =
                saved_attachment_ids.contains(&(message_id.to_string(), id.clone()));
            let bytes = if already_saved {
                None
            } else {
                Some(match body.and_then(|body| body.data.as_deref()) {
                    Some(data) => URL_SAFE
                        .decode(data)
                        .map_err(|error| format!("Could not decode Gmail attachment: {error}"))?,
                    None => match attachment_id {
                        Some(attachment_id) => {
                            get_gmail_attachment(client, access_token, message_id, attachment_id)?
                        }
                        None if body.and_then(|body| body.size).unwrap_or_default() == 0 => {
                            Vec::new()
                        }
                        None => return Err(format!("Gmail attachment {name} has no content.")),
                    },
                })
            };
            let name = safe_attachment_name(name, &id);
            let content_type = part
                .mime_type
                .clone()
                .unwrap_or_else(|| "application/octet-stream".to_string());
            attachments.push(GmailReplyAttachment {
                id: id.clone(),
                name: name.clone(),
                content_type: content_type.clone(),
                size: bytes.as_ref().map_or_else(
                    || body.and_then(|body| body.size).unwrap_or_default(),
                    |b| b.len() as u64,
                ),
            });
            if let Some(data) = bytes {
                stored.push(crate::gmail_reply_archive::GmailReplyAttachmentBlob {
                    thread_id: thread_id.to_string(),
                    message_id: message_id.to_string(),
                    attachment_id: id,
                    data,
                });
            }
        }
        attachments.extend(collect_attachments(
            client,
            access_token,
            thread_id,
            message_id,
            part,
            saved_attachment_ids,
            stored,
        )?);
    }
    Ok(attachments)
}

pub(super) fn get_gmail_attachment(
    client: &Client,
    access_token: &str,
    message_id: &str,
    attachment_id: &str,
) -> Result<Vec<u8>, String> {
    let response = client
        .get(format!(
            "{}/messages/{message_id}/attachments/{attachment_id}",
            super::super::GMAIL_API
        ))
        .bearer_auth(access_token)
        .send()
        .map_err(|error| format!("Could not read Gmail attachment: {error}"))?;
    let body: GmailAttachmentResponse = super::super::response_json(response)?;
    URL_SAFE
        .decode(body.data)
        .map_err(|error| format!("Could not decode Gmail attachment: {error}"))
}

fn safe_attachment_name(name: &str, fallback: &str) -> String {
    let name = name.rsplit(['/', '\\']).next().unwrap_or("").trim();
    if name.is_empty() || name.chars().any(char::is_control) {
        format!("attachment-{fallback}")
    } else {
        name.to_string()
    }
}

#[cfg(test)]
mod tests {
    use std::collections::HashSet;

    use super::super::super::reply_body::GmailPayload;
    use super::collect_attachments;
    use reqwest::blocking::Client;

    #[test]
    fn stores_nested_attachment_bytes_without_base64_wrapping() {
        let payload: GmailPayload = serde_json::from_str(
            r#"{"mimeType":"multipart/mixed","parts":[{"partId":"2","mimeType":"application/octet-stream","filename":"report.bin","body":{"size":4,"data":"AAECAw=="}}]}"#,
        )
        .unwrap();
        let mut stored = Vec::new();
        let attachments = collect_attachments(
            &Client::new(),
            "token",
            "thread",
            "message",
            &payload,
            &HashSet::new(),
            &mut stored,
        )
        .unwrap();

        assert_eq!(attachments[0].name, "report.bin");
        assert_eq!(stored[0].data, [0, 1, 2, 3]);
    }

    #[test]
    fn reuses_saved_attachment_metadata_without_storing_bytes_again() {
        let payload: GmailPayload = serde_json::from_str(
            r#"{"mimeType":"multipart/mixed","parts":[{"partId":"2","mimeType":"application/octet-stream","filename":"report.bin","body":{"size":4,"data":"AAECAw=="}}]}"#,
        )
        .unwrap();
        let mut stored = Vec::new();
        let saved_ids = HashSet::from([("message".to_string(), "2".to_string())]);
        let attachments = collect_attachments(
            &Client::new(),
            "token",
            "thread",
            "message",
            &payload,
            &saved_ids,
            &mut stored,
        )
        .unwrap();

        assert_eq!(attachments[0].size, 4);
        assert!(stored.is_empty());
    }
}
