use std::net::TcpStream;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};
use tungstenite::stream::MaybeTlsStream;
use tungstenite::{connect, Message};

use crate::scheduler::{fetch_jobs, SchedulerSettings, SchedulerState};

const EVENT: &str = "scheduler-status";
const READ_TIMEOUT: Duration = Duration::from_secs(20);
const PING_INTERVAL: Duration = Duration::from_secs(15);
const POLL_INTERVAL: Duration = Duration::from_secs(20);

pub fn spawn_subscriber(app: AppHandle, settings: SchedulerSettings, state: &SchedulerState) {
    let stop = Arc::new(AtomicBool::new(false));
    if let Some(previous) = state.stop.lock().unwrap().replace(Arc::clone(&stop)) {
        previous.store(true, Ordering::SeqCst);
    }
    let handle = thread::spawn(move || run(app, settings, &stop));
    *state.handle.lock().unwrap() = Some(handle);
}

fn run(app: AppHandle, settings: SchedulerSettings, stop: &AtomicBool) {
    let mut failures = 0u32;
    let mut polls = 0u32;
    while !stop.load(Ordering::SeqCst) {
        if failures < 3 {
            match read_websocket(&app, &settings, stop) {
                Ok(false) => {
                    failures = 0;
                    polls = 0;
                    thread::sleep(Duration::from_secs(1));
                }
                Ok(true) => {
                    failures = 0;
                    polls = 0;
                }
                Err(_) => failures += 1,
            }
            if failures < 3 {
                thread::sleep(Duration::from_secs(u64::from(failures.saturating_mul(2)).clamp(1, 15)));
                continue;
            }
        }
        if let Ok(jobs) = fetch_jobs(&settings) {
            let _ = app.emit(EVENT, json!({ "type": "snapshot", "jobs": jobs }));
        }
        polls += 1;
        if polls % 5 == 0 {
            failures = 0;
        }
        thread::sleep(POLL_INTERVAL);
    }
}

fn read_websocket(
    app: &AppHandle,
    settings: &SchedulerSettings,
    stop: &AtomicBool,
) -> Result<bool, String> {
    let url = websocket_url(&settings.url);
    let (mut socket, _response) = connect(url.as_str()).map_err(|error| error.to_string())?;
    socket
        .write(Message::Text(
            json!({ "type": "auth", "apiKey": settings.api_key })
            .to_string()
            .into(),
        ))
        .map_err(|error| error.to_string())?;
    tune_stream(socket.get_mut());
    if let Ok(jobs) = fetch_jobs(settings) {
        let _ = app.emit(EVENT, json!({ "type": "snapshot", "jobs": jobs }));
    }
    let mut last_ping = Instant::now();
    loop {
        if stop.load(Ordering::SeqCst) {
            return Ok(false);
        }
        match socket.read() {
            Ok(Message::Text(text)) => {
                if let Ok(value) = serde_json::from_str::<Value>(&text) {
                    if value.get("type").and_then(Value::as_str) == Some("job") {
                        let _ = app.emit(EVENT, value);
                    }
                }
                last_ping = Instant::now();
            }
            Ok(Message::Close(_)) => return Ok(false),
            Ok(_) => {}
            Err(tungstenite::Error::Io(error))
                if error.kind() == std::io::ErrorKind::WouldBlock
                    || error.kind() == std::io::ErrorKind::TimedOut =>
            {
                if last_ping.elapsed() >= PING_INTERVAL {
                    socket
                        .write(Message::Ping(Vec::new().into()))
                        .map_err(|error| error.to_string())?;
                    last_ping = Instant::now();
                }
            }
            Err(_) => return Ok(false),
        }
    }
}

fn websocket_url(api_url: &str) -> String {
    if let Some(rest) = api_url.strip_prefix("https://") {
        format!("wss://{rest}/ws")
    } else if let Some(rest) = api_url.strip_prefix("http://") {
        format!("ws://{rest}/ws")
    } else {
        api_url.to_string()
    }
}

fn tune_stream(stream: &mut MaybeTlsStream<TcpStream>) {
    match stream {
        MaybeTlsStream::Plain(stream) => tune_tcp(stream),
        MaybeTlsStream::Rustls(stream) => tune_tcp(&mut stream.sock),
        _ => {}
    }
}

fn tune_tcp(stream: &mut TcpStream) {
    let _ = stream.set_read_timeout(Some(READ_TIMEOUT));
    let _ = stream.set_write_timeout(Some(READ_TIMEOUT));
    let _ = stream.set_nodelay(true);
}