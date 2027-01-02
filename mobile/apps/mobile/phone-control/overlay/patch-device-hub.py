
# Added by Dani Dex. The build appends this to enable-quick-launch.py, which runs in the build copy of
# Device Hub after the patches of cell-use. Each text must be there exactly once.
def change(path, before, after):
    file = Path(path)
    source = file.read_text()
    if source.count(before) != 1:
        raise SystemExit(f'{path}: expected once: {before}')
    file.write_text(source.replace(before, after))


# The services that tell which app is in front.
change('Rust/DeviceHubFFI/Cargo.toml', '"display_stream", "mobile_image_mounter"]',
       '"display_stream", "mobile_image_mounter", "dvt"]')
# cell-use only lets the Home button through.
change(protocol, 'button: DhHardwareButton::Home, phase: DhButtonPhase::Tap',
       'button: DhHardwareButton::Home | DhHardwareButton::Lock | DhHardwareButton::VolumeUp\n'
       '                             | DhHardwareButton::VolumeDown, phase: DhButtonPhase::Tap')
change(protocol, 'let launches = quick_launch::serve(adapter.clone(), handshake.clone());',
       'let (info_adapter, info_handshake) = (adapter.clone(), handshake.clone());\n'
       '    let (launch_adapter, launch_handshake) = (adapter.clone(), handshake.clone());\n'
       '    let launches = async move {\n'
       '        tokio::join!(quick_launch::serve(launch_adapter, launch_handshake),\n'
       '                     phone_info::serve(info_adapter, info_handshake));\n'
       '    };')
