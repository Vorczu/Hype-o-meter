window.HYPE_CONFIG = {
  channel: "vorczu",
  // Name of your Twitch channel

  // "matches" = counts specific emotes/keywords
  // "messages" = counts every message
  hypeMode: "matches",

  // Maximum value of the hype gauge (defines when the bar is full)
  gaugeMaxValue: 100,

  // Multiplier applied to each detected hit (can increase/decrease sensitivity - 1,2,3 or 0.1,0.2,0.3 etc.)
  hitMultiplier: 1,

  // Colors of the gauge bar (used as gradient or steps)
  gaugeBarColors: ["#eaff4f", "#ffd15a", "#ff845e"],

  // Blur effect applied to the gauge bar (in pixels)
  gaugeBarBlurPx: 4,

  // Background image file for the widget
  gaugeBackgroundImage: "bg.jpg",

  // Opacity of the background image (0 = fully transparent, 1 = fully visible)
  gaugeBackgroundOpacity: 0.95,

  // List of emotes to track (used only in "matches" mode)
  emotes: ["KEKW", "PogChamp", "OMEGALUL"],

  // List of keywords to track (used only in "matches" mode)
  keywords: ["hype", "wow"],
};
