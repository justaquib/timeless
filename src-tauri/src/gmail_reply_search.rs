use std::collections::HashSet;

use reqwest::blocking::Client;

use super::{GMAIL_API, GmailMessagePage, get_gmail_message, referenced_ids, response_json};

pub(crate) struct ReplyRef {
    pub(crate) thread_id: String,
    pub(crate) received_at: u64,
}

pub(crate) fn find_reply_messages(
    client: &Client,
    access_token: &str,
    tracked_ids: &HashSet<String>,
    earliest_sent_at: u64,
    inbox_only: bool,
) -> Result<Vec<ReplyRef>, String> {
    let earliest_relevant = earliest_sent_at.saturating_sub(86_400);
    let inbox_filter = if inbox_only { "in:inbox " } else { "" };
    let query = if earliest_sent_at > 0 {
        format!("{inbox_filter}after:{earliest_relevant}")
    } else {
        format!("{inbox_filter}after:1970/01/01")
    };
    let earliest_relevant_millis = earliest_relevant.saturating_mul(1_000);
    let mut page_token: Option<String> = None;
    let mut seen = HashSet::new();
    let mut replies = Vec::new();

    loop {
        let mut request = client
            .get(format!("{GMAIL_API}/messages"))
            .bearer_auth(access_token)
            .query(&[("q", query.as_str()), ("maxResults", "100")]);
        if let Some(token) = page_token.as_deref() {
            request = request.query(&[("pageToken", token)]);
        }
        let response = request
            .send()
            .map_err(|error| format!("Could not list Gmail messages: {error}"))?;
        let page: GmailMessagePage = response_json(response)?;
        for message in page.messages.unwrap_or_default() {
            let metadata = get_gmail_message(client, access_token, &message.id, "metadata")?;
            if metadata.label_ids.iter().any(|label| label == "SENT") {
                continue;
            }
            let received_at = metadata
                .internal_date
                .parse::<u64>()
                .map_err(|error| format!("Gmail returned an invalid message date: {error}"))?;
            if received_at < earliest_relevant_millis {
                continue;
            }
            if let Some(payload) = metadata.payload {
                let headers = &payload.headers;
                let is_reply = headers
                    .iter()
                    .filter(|header| {
                        matches!(
                            header.name.to_ascii_lowercase().as_str(),
                            "in-reply-to" | "references"
                        )
                    })
                    .any(|header| {
                        referenced_ids(&header.value)
                            .iter()
                            .any(|message_id| tracked_ids.contains(message_id))
                    });
                if is_reply && seen.insert(message.id.clone()) {
                    if metadata.thread_id.is_empty() {
                        return Err("Gmail returned a reply without a conversation ID.".into());
                    }
                    replies.push(ReplyRef {
                        thread_id: metadata.thread_id,
                        received_at,
                    });
                }
            }
        }
        match page.next_page_token {
            Some(token) => page_token = Some(token),
            None => break,
        }
    }

    Ok(replies)
}
