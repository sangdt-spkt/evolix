use std::sync::Arc;

use tauri::State;

use crate::askpass::Askpass;
use crate::error::Result;

/// Answer a credential prompt; `None` cancels it.
#[tauri::command]
pub async fn askpass_reply(
    ask: State<'_, Arc<Askpass>>,
    id: u32,
    value: Option<String>,
) -> Result<()> {
    ask.reply(id, value.as_deref());
    Ok(())
}
