use base64::{Engine as _, engine::general_purpose::URL_SAFE};
use serde::{Deserialize, Serialize};

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct GmailPayload {
    pub(super) part_id: Option<String>,
    pub(super) filename: Option<String>,
    pub(super) mime_type: Option<String>,
    #[serde(default)]
    pub(super) headers: Vec<GmailHeader>,
    pub(super) body: Option<GmailBody>,
    #[serde(default)]
    pub(super) parts: Vec<GmailPayload>,
}

#[derive(Deserialize, Serialize)]
pub(super) struct GmailHeader {
    pub(super) name: String,
    pub(super) value: String,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct GmailBody {
    pub(super) attachment_id: Option<String>,
    pub(super) size: Option<u64>,
    pub(super) data: Option<String>,
}

pub(super) fn header_value<'a>(headers: &'a [GmailHeader], name: &str) -> Option<&'a str> {
    headers
        .iter()
        .find(|header| header.name.eq_ignore_ascii_case(name))
        .map(|header| header.value.as_str())
}

pub(super) fn message_body(payload: &GmailPayload) -> Result<String, String> {
    let plain_text = find_body(payload, "text/plain");
    if let Some(data) = plain_text.or_else(|| find_body(payload, "text/html")) {
        let decoded = URL_SAFE
            .decode(data)
            .map_err(|error| format!("Could not decode Gmail reply body: {error}"))?;
        let text = String::from_utf8_lossy(&decoded).into_owned();
        return Ok(if plain_text.is_some() {
            text
        } else {
            html_to_text(&text)
        });
    }
    Ok(String::new())
}

pub(super) fn message_html_body(payload: &GmailPayload) -> Result<Option<String>, String> {
    find_body(payload, "text/html").map(decode_body).transpose()
}

fn find_body<'a>(payload: &'a GmailPayload, mime_type: &str) -> Option<&'a str> {
    if payload
        .filename
        .as_deref()
        .is_some_and(|name| !name.is_empty())
    {
        return None;
    }
    if payload
        .mime_type
        .as_deref()
        .is_some_and(|value| value.eq_ignore_ascii_case(mime_type))
    {
        if let Some(data) = payload.body.as_ref().and_then(|body| body.data.as_deref()) {
            return Some(data);
        }
    }
    payload
        .parts
        .iter()
        .find_map(|part| find_body(part, mime_type))
}

fn decode_body(data: &str) -> Result<String, String> {
    let decoded = URL_SAFE
        .decode(data)
        .map_err(|error| format!("Could not decode Gmail reply body: {error}"))?;
    String::from_utf8(decoded)
        .map_err(|error| format!("Gmail returned invalid UTF-8 message content: {error}"))
}

fn html_to_text(html: &str) -> String {
    let mut text = String::with_capacity(html.len());
    let mut in_tag = false;
    for character in html.chars() {
        match character {
            '<' => in_tag = true,
            '>' => {
                in_tag = false;
                text.push(' ');
            }
            _ if !in_tag => text.push(character),
            _ => {}
        }
    }
    text.replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .trim()
        .to_string()
}

#[cfg(test)]
mod tests {
    use super::{GmailPayload, message_body};

    #[test]
    fn decodes_nested_plain_text_reply_body() {
        let payload: GmailPayload = serde_json::from_str(
            r#"{"mimeType":"multipart/alternative","parts":[{"mimeType":"text/plain","body":{"data":"SGVsbG8gZnJvbSB0aGUgY2xpZW50"}}]}"#,
        )
        .unwrap();
        assert_eq!(message_body(&payload).unwrap(), "Hello from the client");
    }

    #[test]
    fn converts_html_only_reply_body_to_text() {
        let payload: GmailPayload = serde_json::from_str(
            r#"{"mimeType":"text/html","body":{"data":"PHA-SGVsbG8gJmFtcDsgd29ybGQ8L3A-"}}"#,
        )
        .unwrap();
        assert_eq!(message_body(&payload).unwrap(), "Hello & world");
    }
}
