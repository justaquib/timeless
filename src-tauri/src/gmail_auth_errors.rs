fn has_google_error_reason(body: &str, expected: &[&str]) -> bool {
    let Ok(value) = serde_json::from_str::<serde_json::Value>(body) else {
        return false;
    };
    let Some(error) = value.get("error") else {
        return false;
    };
    let reasons = error
        .get("errors")
        .and_then(serde_json::Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|entry| entry.get("reason").and_then(serde_json::Value::as_str));
    let detail_reasons = error
        .get("details")
        .and_then(serde_json::Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|entry| entry.get("reason").and_then(serde_json::Value::as_str));
    reasons
        .chain(detail_reasons)
        .any(|reason| expected.contains(&reason))
}

pub(super) fn is_gmail_api_disabled_error(body: &str) -> bool {
    has_google_error_reason(body, &["accessNotConfigured", "SERVICE_DISABLED"])
}

pub(super) fn is_insufficient_scope_error(body: &str) -> bool {
    has_google_error_reason(body, &["ACCESS_TOKEN_SCOPE_INSUFFICIENT"])
}
