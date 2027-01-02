require 'digest'
require 'fileutils'

# The keyword spotting model for "Hey Dani", from the `kws-models` release of k2-fsa/sherpa-onnx
# (Apache-2.0). It is fetched on `pod install` and checked against this hash; it is not in the repository.
WAKE_MODEL = 'sherpa-onnx-kws-zipformer-zh-en-3M-2025-12-20'
WAKE_MODEL_URL = "https://github.com/k2-fsa/sherpa-onnx/releases/download/kws-models/#{WAKE_MODEL}.tar.bz2"
WAKE_MODEL_SHA256 = '68447f4fbc67e70eee3a93961f36e81e98f47aef73ce7e7ca00885c6cd3616a6'
# The name that WakeDecoder.swift opens => the name in the archive. The rest of it is not used.
WAKE_MODEL_FILES = {
  'encoder.int8.onnx' => 'encoder-epoch-13-avg-2-chunk-16-left-64.int8.onnx',
  'decoder.onnx' => 'decoder-epoch-13-avg-2-chunk-16-left-64.onnx',
  'joiner.int8.onnx' => 'joiner-epoch-13-avg-2-chunk-16-left-64.int8.onnx',
  'tokens.txt' => 'tokens.txt'
}

wake_vendor = File.join(__dir__, 'vendor')
wake_model = File.join(wake_vendor, 'wake')
wake_marker = File.join(wake_vendor, "#{WAKE_MODEL}.verified")
unless File.exist?(wake_marker) && WAKE_MODEL_FILES.keys.all? { |name| File.file?(File.join(wake_model, name)) }
  FileUtils.rm_rf(wake_vendor)
  FileUtils.mkdir_p(wake_model)
  archive = File.join(wake_vendor, "#{WAKE_MODEL}.tar.bz2")
  system('curl', '--fail', '--location', '--silent', '--show-error', '--retry', '3', '--output', archive, WAKE_MODEL_URL) ||
    raise("DaniDexGlasses: could not download #{WAKE_MODEL_URL}")
  actual = Digest::SHA256.file(archive).hexdigest
  unless actual == WAKE_MODEL_SHA256
    FileUtils.rm_rf(wake_vendor)
    raise("DaniDexGlasses: #{WAKE_MODEL}.tar.bz2 has SHA-256 #{actual}, expected #{WAKE_MODEL_SHA256}")
  end
  system('tar', '-xjf', archive, '-C', wake_vendor, *WAKE_MODEL_FILES.values.map { |name| "#{WAKE_MODEL}/#{name}" }) ||
    raise("DaniDexGlasses: could not unpack #{WAKE_MODEL}.tar.bz2")
  WAKE_MODEL_FILES.each { |name, source| FileUtils.mv(File.join(wake_vendor, WAKE_MODEL, source), File.join(wake_model, name)) }
  FileUtils.rm_rf([archive, File.join(wake_vendor, WAKE_MODEL)])
  File.write(wake_marker, WAKE_MODEL_SHA256)
end

Pod::Spec.new do |s|
  s.name           = 'DaniDexGlasses'
  s.version        = '1.0.0'
  s.summary        = 'Phone audio, voice, alerts and "Hey Dani" for the Dani glasses'
  s.description    = 'The iOS calls the glasses logic cannot make from JavaScript.'
  s.license        = 'PolyForm-Noncommercial-1.0.0'
  s.author         = 'dani-dex'
  s.homepage       = 'https://openbot.run'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # It vendors SherpaOnnxC.xcframework, which also runs the wake word. Do not link a second copy.
  s.dependency 'DaniDexSpeech'

  s.source_files = '*.swift'
  s.resource_bundles = { 'DaniDexWake' => ['vendor/wake/*'] }
  s.frameworks = 'AVFoundation', 'UserNotifications'
  # iOS 26. The app also starts on older versions, which do not have it.
  s.weak_frameworks = 'AlarmKit'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
