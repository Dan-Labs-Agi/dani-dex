Pod::Spec.new do |s|
  s.name           = 'DaniDexGlasses'
  s.version        = '1.0.0'
  s.summary        = 'Phone audio, voice and alerts for the Dani glasses'
  s.description    = 'The iOS calls the glasses logic cannot make from JavaScript.'
  s.license        = 'PolyForm-Noncommercial-1.0.0'
  s.author         = 'dani-dex'
  s.homepage       = 'https://openbot.run'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '*.swift'
  s.frameworks = 'AVFoundation', 'UserNotifications'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
