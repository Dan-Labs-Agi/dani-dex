import CoreGraphics
import Foundation

/** A small grey copy of one picture of the screen, to compare it with another. Row 0 is the top. */
struct Glance: Equatable {
  static let columns = 48
  static let rows = 104
  /** The status bar: its clock and icons change by themselves. */
  private static let skipped = 6
  private static let bandRows = 7
  static let bands = (rows - skipped) / bandRows

  private let cells: [UInt8]

  init?(_ image: CGImage) {
    var cells = [UInt8](repeating: 0, count: Self.columns * Self.rows)
    let drawn = cells.withUnsafeMutableBytes { raw -> Bool in
      guard
        let context = CGContext(
          data: raw.baseAddress, width: Self.columns, height: Self.rows, bitsPerComponent: 8,
          bytesPerRow: Self.columns, space: CGColorSpaceCreateDeviceGray(),
          bitmapInfo: CGImageAlphaInfo.none.rawValue)
      else { return false }
      context.interpolationQuality = .medium
      context.draw(image, in: CGRect(x: 0, y: 0, width: Self.columns, height: Self.rows))
      return true
    }
    if !drawn { return nil }
    self.cells = cells
  }

  /** Which horizontal bands look different: a third of the band changed. */
  func changedBands(from other: Glance) -> [Bool] {
    (0..<Self.bands).map { band in
      let start = (Self.skipped + band * Self.bandRows) * Self.columns
      let size = Self.bandRows * Self.columns
      var changed = 0
      for index in start..<(start + size) where difference(other, index) > 12 { changed += 1 }
      return changed * 3 >= size
    }
  }

  func looksLike(_ other: Glance) -> Bool { !changedBands(from: other).contains(true) }

  /** True when not even a word changed, so that a reading of the other picture still holds. */
  func same(as other: Glance) -> Bool {
    for index in (Self.skipped * Self.columns)..<cells.count where difference(other, index) > 6 { return false }
    return true
  }

  private func difference(_ other: Glance, _ index: Int) -> Int {
    abs(Int(cells[index]) - Int(other.cells[index]))
  }
}

/**
 * Counts the screens that were shown. iOS does not say when another window comes up, so a new number
 * means that a band of the picture changed: another app, an alert, the keyboard, a banner, a scroll.
 * A band that moves all the time, such as a video, does not count until it comes to rest.
 */
struct ScreenWatch {
  private(set) var generation = 1
  private var reference: Glance?
  private var previous: Glance?
  private var movingSince = [Double?](repeating: nil, count: Glance.bands)
  private var lastMotion = [Double](repeating: 0, count: Glance.bands)

  private static let restlessAfter = 1.2
  private static let calmAfter = 0.6

  /** `holding`: a finger is down, and what it scrolls is still the same screen. */
  mutating func see(_ glance: Glance, at time: Double, holding: Bool) -> Bool {
    let last = previous
    previous = glance
    guard let last, let shown = reference else {
      reference = glance
      return false
    }
    for (band, moved) in glance.changedBands(from: last).enumerated() {
      if moved {
        if movingSince[band] == nil { movingSince[band] = time }
        lastMotion[band] = time
      } else if time - lastMotion[band] > Self.calmAfter {
        movingSince[band] = nil
      }
    }
    if holding { return false }
    let changed = glance.changedBands(from: shown).enumerated().contains { band, differs in
      differs && !restless(band)
    }
    if !changed { return false }
    reference = glance
    generation += 1
    return true
  }

  private func restless(_ band: Int) -> Bool {
    guard let since = movingSince[band] else { return false }
    return lastMotion[band] - since >= Self.restlessAfter
  }
}
