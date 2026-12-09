use tauri::AppHandle;

use crate::gmail_reply_archive::FollowUpStatus;

#[tauri::command]
pub(crate) async fn set_gmail_reply_status(
    app: AppHandle,
    account_email: String,
    thread_id: String,
    status: Option<FollowUpStatus>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        crate::gmail_reply_archive::update_follow_up_status(
            &app,
            &account_email,
            &thread_id,
            status,
        )
    })
    .await
    .map_err(|error| format!("Follow up status update task failed: {error}"))?
}
