import { create } from "./at.js";
import fips from "./fips.json" with { type: "json" };

process.loadEnvFile();

/**
 * @typedef {object} WxAlert
 * @property {object} properties
 * @property {string} properties.effective The effective time of the alert.
 *           Generally when the alert was issued, but for "short-fuse" alerts,
 *           such as severe warning, also the onset time.
 * @property {string} properties.event The event name, such as "severe
 *           thunderstorm watch."
 * @property {string} properties.onset When the hazard described by the alert
 *           is expected to begin.
 */

/**
 * @typedef {object} DateTime
 * @property {string} date The date, in the form January 3
 * @property {string} time The time in 12-hour AM/PM format
 */

/**
 * Mapping of month numbers to month names.
 */
const MONTHS = [
  // There is no month 0 in the ISO format. Just like
  // how people do it.
  "",
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/**
 * Given a state and county, compute an appropriate hash tag.
 *
 * @param {*} state
 * @param {*} county
 * @returns A hash tag as a string.
 */
const hashtag = (state, county) =>
  // Start with a # symbol, of course!
  `#${
    // Flat map the combination of the starting portion of the tag,
    // the county name, and the state name. Do it flat because each
    // component piece may also be split into pieces, and what we
    // want at the end is a single-dimension array.
    ["WeatherAlertFor", county, state]
      .flatMap((s) =>
        // If the part (county or state name) has spaces in it,
        // split along the spaces and process each one.
        s.split(" ").map((part) =>
          // Uppercase the first letter.
          `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`
            // Then remove any non-alphabetic characters.
            .replace(/[^a-zA-Z]/g, ""),
        ),
      )
      // And then smoosh it all together with no spaces in between.
      .join("")
  }`;

/**
 * Parse an ISO8601 datetime string into a normalized human-readable
 * representation.
 *
 * @param {*} datetime ISO8601 datetime string
 * @returns {DateTime}
 */
const parseDateTime = (datetime) => {
  // An ISO string is YYYY-MM-DDTHH:MM:SS
  //
  // Split on the T to separate date from date.
  const [date, time] = datetime.split("T");

  // Within the date, splitting on the dash will give
  // us the year, month, and day. We don't care about
  // the year because if an alert was issued so far in
  // advance tha the year is relevant, the alert is...
  // uh... probably wrong.
  //
  // Also convert the month and day into numbers.
  const [, month, day] = date.split("-").map((v) => +v);

  // Similarly split the time based on the position of
  // the colon character. The hours are in 24-hour
  // format in the ISO string.
  const [hour24, minute] = time.split(":").map((v) => +v);

  // AM or PM is easily determined!
  const ampm = hour24 >= 12 ? "PM" : "AM";

  // The 12-hour format is also straightforward. If the
  // 24-hour is greater than 12, subtract twelve. If
  // the 24-hour is exactly 0, set it to 12. Otherwise,
  // keep it exactly as-is.
  const hour12 = hour24 > 12 ? hour24 - 12 : hour24 === 0 ? 12 : hour24;

  return {
    // Lookup the month name based on the month number, then
    // smoosh the date together.
    date: `${MONTHS[month]} ${day}`,

    // Smoosh the 12-hour, minute (padded to 2 characters with
    // a leading 0, if needed) and AM/PM indicator.
    time: `${hour12}:${`${minute}`.padStart(2, "0")} ${ampm}`,
  };
};

/**
 * Given an alert, state, and county, build the text of a
 * Bluesky post.
 *
 * @param {WxAlert} alert An api.weather.gov alert object.
 * @param {string} state The name of the state this alert applies to.
 * @param {string} county The name of the county this alert applies to.
 * @returns {string} The post text.
 */
const getPostText = (alert, state, county) => {
  // If the effective and onset dates are identical, then we only
  // need to announce that the alert exists; it is active NOW.
  if (alert.properties.effective === alert.properties.onset) {
    return `${alert.properties.event} issued for ${county}, ${state}.`;
  }

  // Otherwise, we want to include when hazardous conditions are
  // expected to begin.
  const onset = parseDateTime(alert.properties.onset);

  return [
    `${alert.properties.event} issued for ${county}, ${state}.`,
    `Hazardous conditions are expected by ${onset.time} on ${onset.date}.`,
  ].join(" ");
};

/**
 * Post an alert for a state and county to Bluesky.
 *
 * @param {WxAlert} alert An api.weather.gov alert object.
 * @param {string} state The name of the state this alert applies to.
 * @param {string} county The name of the county this alert applies to.
 */
const postAlert = (alert, state, county) => {
  const hash = hashtag(state, county);
  const message = `${getPostText(alert, state, county)}\n\n${hash}`;

  // Bluesky uses "facets" to add rich text to posts. Hash tags are
  // an example of rich text. Links too, so if we ever get authoritative
  // links to alerts, those would be added here too, like the tags.
  const facets = [
    {
      // A facet describes a block of text in the post. The block
      // of text is described by starting and ending byte marks.
      // Since all of our text is ASCII, we can just use string
      // lengths without thinking about Unicode stuff.
      index: {
        byteStart: message.length - hash.length,
        byteEnd: message.length,
      },
      // Finally, we have a list of features that apply to this
      // facet block. Here's where we say we're adding a tag and
      // what it is. The tag must NOT include the # mark, and it
      // MUST OTHERWISE match the text in the block described
      // in the index above.
      features: [{ $type: "app.bsky.richtext.facet#tag", tag: hash.slice(1) }],
    },
  ];

  const record = {
    text: message,
    $type: "app.bsky.feed.post",
    langs: ["en"],
    createdAt: new Date(),
    facets,
  };

  create(record);
};

const main = async () => {
  // Open a websocket to the AT Jetstream. We'll use the Bluesky
  // relays by default because they're simplest.
  const socket = new WebSocket(
    `wss://jetstream.us-east.bsky.network/xrpc/network.bsky.jetstream.subscribeEvents?dids=${process.env.AT_ALERT_SOURCE_DID}&collections=${process.env.AT_ALERT_SOURCE_COLLECTION}&kinds=commit`,
  );

  socket.addEventListener("message", (event) => {
    const data = JSON.parse(event.data).payload;

    if (data.operation === "create") {
      // The SAME codes in the alert describe the counties that
      // the alert applies to. Loop over all the counties.
      data.record.properties.geocode.SAME.forEach((code) => {
        // An NWS SAME code is the same as a FIPS code with a
        // leading 0. The state code is the first two digits,
        // the county code is the next three digits.
        const [, state, county] = code.match(/^0(\d{2})(\d{3})$/) ?? [];

        if (state && county) {
          // Some alerts do not apply to a state, like marine
          // hazards, primarily.
          if (state in fips) {
            // Just to be safe, also ensure that the county
            // exists in the state.
            if (county in fips[state].counties) {
              // If we have a state and a county, post this sucker.
              postAlert(
                data.record,
                fips[state].state,
                fips[state].counties[county],
              );
            }
          }
        }
      });
    }
  });

  // Keep scheduling a future event so there's something in the
  // event loop to keep the process running.
  setInterval(() => {}, 1 << 30);
};

if (import.meta.main) {
  main();
}
