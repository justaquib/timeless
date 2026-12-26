use serde::{Deserialize, Serialize};

const DEFAULT_PROVIDER: &str = "ollama";
const DEFAULT_OLLAMA_MODEL: &str = "llama3";
const DEFAULT_GEMINI_MODEL: &str = "gemini-2.5-flash";
const DEFAULT_GEMINI_FALLBACK: &str = "gemini-2.5-flash-lite";
const DEFAULT_OPENAI_MODEL: &str = "gpt-4o-mini";
const DEFAULT_OPENAI_BASE_URL: &str = "https://api.openai.com/v1";
const DEFAULT_OLLAMA_BASE_URL: &str = "http://localhost:11434";

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AiSettings {
    pub(crate) provider: String,
    pub(crate) api_key: String,
    pub(crate) base_url: String,
    pub(crate) primary_model: String,
    pub(crate) fallback_model: String,
}

impl Default for AiSettings {
    fn default() -> Self {
        Self {
            provider: DEFAULT_PROVIDER.into(),
            api_key: String::new(),
            base_url: String::new(),
            primary_model: DEFAULT_OLLAMA_MODEL.into(),
            fallback_model: String::new(),
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicAiSettings {
    pub provider: String,
    pub api_key_set: bool,
    pub base_url: String,
    pub primary_model: String,
    pub fallback_model: String,
    pub requires_api_key: bool,
}

impl From<&AiSettings> for PublicAiSettings {
    fn from(settings: &AiSettings) -> Self {
        Self {
            provider: settings.provider.clone(),
            api_key_set: !settings.api_key.trim().is_empty(),
            base_url: settings.base_url.clone(),
            primary_model: settings.primary_model.clone(),
            fallback_model: settings.fallback_model.clone(),
            requires_api_key: settings.provider != "ollama",
        }
    }
}

impl AiSettings {
    pub(crate) fn base_url(&self) -> String {
        if !self.base_url.trim().is_empty() {
            return self.base_url.trim().to_string();
        }
        match self.provider.as_str() {
            "gemini" => String::new(),
            "openai" => DEFAULT_OPENAI_BASE_URL.into(),
            "ollama" => DEFAULT_OLLAMA_BASE_URL.into(),
            _ => String::new(),
        }
    }

    pub(crate) fn api_key_required(&self) -> bool {
        self.provider != "ollama"
    }

    pub(crate) fn default_models(&self) -> (String, String) {
        match self.provider.as_str() {
            "gemini" => (DEFAULT_GEMINI_MODEL.into(), DEFAULT_GEMINI_FALLBACK.into()),
            "openai" => (DEFAULT_OPENAI_MODEL.into(), DEFAULT_OPENAI_MODEL.into()),
            _ => (DEFAULT_OLLAMA_MODEL.into(), String::new()),
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AiSettingsInput {
    pub(crate) provider: String,
    pub(crate) api_key: String,
    pub(crate) base_url: String,
    pub(crate) primary_model: String,
    pub(crate) fallback_model: String,
}
