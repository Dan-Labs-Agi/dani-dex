Pod::Spec.new do |s|
  s.name           = 'DaniDexDash'
  s.version        = '1.0.0'
  s.summary        = 'Phone audio, screen, input, vault and video for Dash'
  s.description    = 'The iOS calls that the Dash logic cannot make from JavaScript.'
  s.license        = 'PolyForm-Noncommercial-1.0.0'
  s.author         = 'dani-dex'
  s.homepage       = 'https://openbot.run'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.dependency 'ExpoNotifications'
  # The same pod as `react-native-webrtc`, which decides its version.
  s.dependency 'JitsiWebRTC'

  s.source_files = '*.{h,m,swift}'
  s.public_header_files = 'DashVideoEncoder.h'
  s.frameworks = 'AVFoundation', 'BackgroundTasks', 'CoreVideo', 'LocalAuthentication', 'Security', 'UserNotifications', 'Vision'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
