# Post NWS weather alerts to Bluesky

This tool subscribes to the AT protocol Jetstream (via the Bluesky relays) to watch from NWS weather alerts published using [at-alerts](https://code.suddenlygreg.com/weather/at-alerts) to the handle [@weather-alerts.mytinygiraffe.com](https://bsky.app/profile/weather-alerts.mytinygiraffe.com) as `com.mytinygiraffe.wx.alert.v1` messages, and then creates Bluesky posts for each one with hashtags identifying the states and counties they apply to.

These alerts are _**not**_ authoritative.

### Configuration

Configuration is handled by environment variables. All of the environment variables described below are _required_.

| Variable                     | Purpose                                                           |
| ---------------------------- | ----------------------------------------------------------------- |
| `AT_PDS`                     | The PDS to post Bluesky messages to.                              |
| `AT_HANDLE`                  | The handle of the account to post messages as.                    |
| `AT_PASSWORD`                | The password (or token) of the account described by `AT_HANDLE`.  |
| `AT_ALERT_SOURCE_DID`        | The DID of the account to listen for weather alerts from.         |
| `AT_ALERT_SOURCE_COLLECTION` | The name of the lexicon/collection that describes weather alerts. |

Feel free to use the DID `did:plc:akfyudbcwqxkkph5onh3coxn` as the alert source and `com.mytinygiraffe.wx.alert.v1` as the collection. These are actively fetching and publishing NWS weather alerts. They are _**not**_ authoritative, but they do exist. Otherwise, you will need to create your own service for publishing those alerts to a PDS.
