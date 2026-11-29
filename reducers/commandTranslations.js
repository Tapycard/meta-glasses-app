export const commandTranslations = {
  // Command Names
  SOS号码: "SOS Numbers",
  中心号码: "Center Number",
  重启: "Restart",
  即时定位: "Real-time Location",
  远程关机: "Remote Shutdown",
  防脱落开关: "Fall Protection",
  设置闹钟: "Set Alarm",
  GPS上传间隔: "GPS Upload Interval",
  电话本: "Phone Book",
  上课防打扰: "Class Mode",
  自动接听: "Auto Answer",
  心率上传间隔: "Heart Rate Interval",
  测量心率血压: "Measure Vitals",
  寻找设备: "Find Device",
  睡眠时间段: "Sleep Schedule",
  体温实时测量: "Real-time Temperature",
  体温定时上传间隔: "Temperature Interval",
  跌倒报警开关: "Fall Alert",

  // Command Descriptions
  "Configure SOS号码": "Configure emergency contact numbers",
  "Configure 中心号码": "Configure center contact number",
  "Configure 重启": "Restart the device",
  "Configure 即时定位": "Get current device location",
  "Configure 远程关机": "Remotely power off the device",
  "Configure 防脱落开关": "Toggle fall detection protection",
  "Configure 设置闹钟": "Set device alarm times",
  "Configure GPS上传间隔": "Set GPS data upload frequency",
  "Configure 电话本": "Manage phone book contacts",
  "Configure 上课防打扰": "Set do not disturb during class hours",
  "Configure 自动接听": "Configure auto answer settings",
  "Configure 心率上传间隔": "Set heart rate data upload frequency",
  "Configure 测量心率血压": "Measure heart rate and blood pressure",
  "Configure 寻找设备": "Ring the device to locate it",
  "Configure 睡眠时间段": "Set sleep monitoring schedule",
  "Configure 体温实时测量": "Measure temperature in real-time",
  "Configure 体温定时上传间隔": "Set temperature data upload frequency",
  "Configure 跌倒报警开关": "Toggle fall detection alerts",
};

export const translateCommand = (text) => {
  return commandTranslations[text] || text;
};
