use super::{is_timeless_message_id, normalize_message_id, parse_mailbox_header, referenced_ids};

#[test]
fn message_id_comparison_normalizes_brackets_and_case() {
    assert_eq!(
        normalize_message_id("<Timeless-123@example.com>"),
        "timeless-123@example.com"
    );
}

#[test]
fn reply_headers_can_reference_multiple_sent_messages() {
    assert_eq!(
        referenced_ids("<first@example.com> <second@example.com>"),
        vec!["first@example.com", "second@example.com"]
    );
}

#[test]
fn recovery_matches_only_timeless_message_ids() {
    assert!(is_timeless_message_id("<timeless-123@example.com>"));
    assert!(!is_timeless_message_id("<other-123@example.com>"));
}

#[test]
fn parses_gmail_mailbox_headers() {
    assert_eq!(
        parse_mailbox_header("Client Name <client@example.com>"),
        Some(("Client Name".into(), "client@example.com".into()))
    );
    assert_eq!(
        parse_mailbox_header("client@example.com"),
        Some((String::new(), "client@example.com".into()))
    );
    assert_eq!(parse_mailbox_header("invalid"), None);
}
