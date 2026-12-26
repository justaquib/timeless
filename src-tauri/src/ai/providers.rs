use std::sync::OnceLock;
use std::time::Duration;

use serde::Deserialize;

use crate::ai::settings::AiSettings;
use crate::ai::customize::clean_body;

const AI_TIMEOUT: Duration = Duration::from_secs(90);

#[derive(Deserialize)]
struct GeminiResponse {
    #[serde(default)]
    candidates: Vec<GeminiCandidate>,
    error: Option<GeminiError>,
}

#[derive(Deserialize)]
struct GeminiCandidate {
    content: Option<GeminiContent>,
}

#[derive(Deserialize)]
struct GeminiContent {
    #[serde(default)]
    parts: Vec<GeminiPart>,
}

#[derive(Deserialize)]
struct GeminiPart {
    text: Option<String>,
}

#[derive(Deserialize)]
struct GeminiError {
    code: Option<u16>,
    message: Option<String>,
    status: Option<String>,
}

#[derive(Deserialize)]
struct GeminiErrorResponse {
    error: Option<GeminiError>,
}

#[derive(Deserialize)]
struct OllamaResponse {
    response: Option<String>,
}

#[derive(Deserialize)]
struct OpenAIChoice {
    message: Option<OpenAIMessage>,
}

#[derive(Deserialize)]
struct OpenAIMessage {
    content: Option<String>,
}

#[derive(Deserialize)]
struct OpenAIResponse {
    #[serde(default)]
    choices: Vec<OpenAIChoice>,
    error: Option<OpenAIError>,
}

#[derive(Deserialize)]
struct OpenAIError {
    message: Option<String>,
    r#type: Option<String>,
    code: Option<String>,
}

fn client() -> &'static reqwest::blocking::Client {
    static CLIENT: OnceLock<reqwest::blocking::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::blocking::Client::builder()
            .timeout(AI_TIMEOUT)
            .build()
            .expect("valid AI HTTP client configuration")
    })
}

fn gemini_error_message(raw: &str, status: u16) -> String {
    let parsed = serde_json::from_str::<GeminiErrorResponse>(raw).ok();
    let error = parsed.and_then(|response| response.error);
    match error {
        Some(error) => format!(
            "HTTP {} ({}): {}",
            error.code.unwrap_or(status),
            error.status.unwrap_or_else(|| "error".into()),
            error.message.unwrap_or_else(|| "unknown error".into())
        ),
        None => format!("HTTP {status}"),
    }
}

fn openai_error_message(raw: &str, status: u16) -> String {
    let parsed = serde_json::from_str::<OpenAIResponse>(raw).ok();
    let error = parsed.and_then(|response| response.error);
    match error {
        Some(error) => format!(
            "HTTP {} ({}): {}",
            error.code.unwrap_or_else(|| status.to_string()),
            error.r#type.unwrap_or_else(|| "error".into()),
            error.message.unwrap_or_else(|| "unknown error".into())
        ),
        None => format!("HTTP {status}"),
    }
}

fn generate_gemini(api_key: &str, model: &str, prompt: &str) -> Result<String, String> {
    let url = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    );
    let payload = serde_json::json!({
        "contents": [{
            "role": "user",
            "parts": [{ "text": prompt }]
        }],
        "generationConfig": {
            "temperature": 0.4,
            "maxOutputTokens": 1200
        }
    });

    let response = client()
        .post(url)
        .header("content-type", "application/json")
        .header("x-goog-api-key", api_key)
        .json(&payload)
        .send()
        .map_err(|error| format!("Could not reach Gemini: {error}"))?;
    let status = response.status();
    let raw = response
        .text()
        .map_err(|error| format!("Could not read the Gemini response: {error}"))?;

    if !status.is_success() {
        return Err(gemini_error_message(&raw, status.as_u16()));
    }

    let parsed: GeminiResponse = serde_json::from_str(&raw)
        .map_err(|error| format!("Could not parse the Gemini response: {error}"))?;
    if let Some(error) = parsed.error {
        return Err(format!(
            "HTTP {} ({}): {}",
            error.code.unwrap_or_else(|| status.as_u16()),
            error.status.unwrap_or_else(|| "error".into()),
            error.message.unwrap_or_else(|| "unknown error".into())
        ));
    }

    let text = parsed
        .candidates
        .first()
        .and_then(|candidate| candidate.content.as_ref())
        .and_then(|content| content.parts.first())
        .and_then(|part| part.text.as_ref())
        .map(|text| text.trim())
        .filter(|text| !text.is_empty());

    Ok(clean_body(
        text.ok_or_else(|| "Gemini returned an empty response.".to_string())?,
    ))
}

fn generate_openai(api_key: &str, base_url: &str, model: &str, prompt: &str) -> Result<String, String> {
    let url = format!("{base_url}/chat/completions");
    let payload = serde_json::json!({
        "model": model,
        "messages": [{ "role": "user", "content": prompt }],
        "temperature": 0.4,
        "max_tokens": 1200
    });

    let response = client()
        .post(url)
        .header("content-type", "application/json")
        .header("authorization", format!("Bearer {api_key}"))
        .json(&payload)
        .send()
        .map_err(|error| format!("Could not reach OpenAI-compatible API: {error}"))?;
    let status = response.status();
    let raw = response
        .text()
        .map_err(|error| format!("Could not read the OpenAI-compatible response: {error}"))?;

    if !status.is_success() {
        return Err(openai_error_message(&raw, status.as_u16()));
    }

    let parsed: OpenAIResponse = serde_json::from_str(&raw)
        .map_err(|error| format!("Could not parse the OpenAI-compatible response: {error}"))?;
    if let Some(error) = parsed.error {
        return Err(format!(
            "HTTP {} ({}): {}",
            error.code.unwrap_or_else(|| status.to_string()),
            error.r#type.unwrap_or_else(|| "error".into()),
            error.message.unwrap_or_else(|| "unknown error".into())
        ));
    }

    let content = parsed
        .choices
        .first()
        .and_then(|choice| choice.message.as_ref())
        .and_then(|message| message.content.as_ref())
        .map(|text| text.trim())
        .filter(|text| !text.is_empty());

    Ok(clean_body(
        content.ok_or_else(|| "OpenAI-compatible API returned an empty response.".to_string())?,
    ))
}

fn generate_ollama(base_url: &str, model: &str, prompt: &str) -> Result<String, String> {
    let url = format!("{base_url}/api/generate");
    let payload = serde_json::json!({
        "model": model,
        "prompt": prompt,
        "stream": false
    });

    let response = client()
        .post(url)
        .header("content-type", "application/json")
        .json(&payload)
        .send()
        .map_err(|error| format!("Could not reach Ollama at {base_url}: {error}"))?;
    let status = response.status();
    let raw = response
        .text()
        .map_err(|error| format!("Could not read the Ollama response: {error}"))?;

    if !status.is_success() {
        return Err(format!("HTTP {status}: {raw}"));
    }

    let parsed: OllamaResponse = serde_json::from_str(&raw)
        .map_err(|error| format!("Could not parse the Ollama response: {error}"))?;

    Ok(clean_body(
        parsed
            .response
            .as_deref()
            .filter(|text| !text.is_empty())
            .ok_or_else(|| "Ollama returned an empty response.".to_string())?,
    ))
}

pub(crate) fn generate_body(settings: &AiSettings, prompt: &str) -> Result<String, String> {
    match settings.provider.as_str() {
        "gemini" => {
            if settings.api_key.trim().is_empty() {
                return Err("Gemini requires an API key.".into());
            }
            generate_gemini(
                &settings.api_key,
                settings.primary_model.as_str().trim(),
                prompt,
            )
        }
        "openai" => {
            if settings.api_key.trim().is_empty() {
                return Err("OpenAI-compatible provider requires an API key.".into());
            }
            generate_openai(
                &settings.api_key,
                settings.base_url.as_str().trim(),
                settings.primary_model.as_str().trim(),
                prompt,
            )
        }
        _ => generate_ollama(
            settings.base_url.as_str().trim(),
            settings.primary_model.as_str().trim(),
            prompt,
        ),
    }
}

pub(crate) fn is_auth_error(error: &str) -> bool {
    let lowered = error.to_lowercase();
    lowered.contains("http 401")
        || lowered.contains("http 403")
        || lowered.contains("api key")
        || lowered.contains("permission denied")
        || lowered.contains("invalid api key")
        || lowered.contains("authentication")
}
