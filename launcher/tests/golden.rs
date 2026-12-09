//! The wire fixtures in `test/golden` and the contract the launcher's generated
//! constants come from: every fixture must round trip unchanged and name an
//! event the contract lists

use serde_json::Value;
use std::fs;
use std::path::PathBuf;
use winui_svelte_launcher::protocol;

fn repository_file(relative: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join(relative)
}

fn contract_group(group: &str) -> Vec<String> {
    let text = fs::read_to_string(repository_file("protocol/contract.json")).unwrap();
    let contract: Value = serde_json::from_str(&text).unwrap();
    contract[group]
        .as_object()
        .unwrap()
        .values()
        .map(|value| value.as_str().unwrap().to_string())
        .collect()
}

#[test]
fn generated_constants_are_the_contracts() {
    let mut events = vec![
        protocol::LIVE_EVENT_REVALIDATE,
        protocol::LIVE_EVENT_ASSET,
        protocol::LIVE_EVENT_DOTNET,
        protocol::LIVE_EVENT_SWAP_RESULT,
    ];
    events.sort_unstable();
    let mut listed = contract_group("liveEvents");
    listed.sort_unstable();
    assert_eq!(events, listed);
    assert!(
        contract_group("launcherSwitches").contains(&protocol::LAUNCHER_SWITCH_APPLY.to_string())
    );
}

#[test]
fn every_fixture_round_trips_unchanged() {
    let events = contract_group("liveEvents");
    let mut count = 0;
    for entry in fs::read_dir(repository_file("test/golden")).unwrap() {
        let path = entry.unwrap().path();
        let text = fs::read_to_string(&path).unwrap();
        let value: Value = serde_json::from_str(&text).unwrap();
        let event = value["event"].as_str().unwrap().to_string();
        assert!(events.contains(&event), "{path:?} names an unknown event");
        assert_eq!(
            serde_json::to_string(&value).unwrap(),
            text.trim(),
            "{path:?}"
        );
        count += 1;
    }
    assert_eq!(count, 7);
}
