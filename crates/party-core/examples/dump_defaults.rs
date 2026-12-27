use party_core::{defaults, models::*};

fn main() {
    let value = serde_json::json!({
        "settings": defaults::settings(),
        "state": defaults::state(),
        "prizes": defaults::prizes(),
        "words": defaults::words(),
        "history": Vec::<HistoryEntry>::new(),
        "blessings": Vec::<Blessing>::new(),
        "roster": Vec::<RosterMember>::new(),
        "programs": defaults::programs(),
    });
    println!("{}", serde_json::to_string_pretty(&value).unwrap());
}
