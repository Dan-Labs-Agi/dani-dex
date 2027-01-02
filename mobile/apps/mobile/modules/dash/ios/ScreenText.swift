import CoreGraphics
import Foundation
import UIKit
import Vision

/** What can be taken from one picture of the screen: its text, and a JPEG for a model. */
enum ScreenText {
  private static let queue = DispatchQueue(label: "run.openbot.dash.text", qos: .userInitiated)
  /** About 7 points: smaller text is not a control. */
  private static let smallest: Float = 0.008
  private static let longSide: CGFloat = 1024
  /** Fits one message of a data channel in base64. */
  private static let maxJpeg = 48_000

  /** Every line of text, with its box in 0...1000 from the top left. Nil when reading failed. */
  static func read(_ image: CGImage) async -> [[String: Any]]? {
    await withCheckedContinuation { done in
      queue.async {
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = false
        request.automaticallyDetectsLanguage = true
        request.minimumTextHeight = smallest
        do {
          try VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
        } catch {
          done.resume(returning: nil)
          return
        }
        let lines = (request.results ?? []).compactMap { found -> [String: Any]? in
          guard let text = found.topCandidates(1).first?.string, !text.isEmpty else { return nil }
          let box = found.boundingBox
          return [
            "text": text,
            "left": Double(box.minX * 1000), "right": Double(box.maxX * 1000),
            "top": Double((1 - box.maxY) * 1000), "bottom": Double((1 - box.minY) * 1000),
          ]
        }
        done.resume(returning: lines)
      }
    }
  }

  static func jpeg(_ image: CGImage) async -> String? {
    await withCheckedContinuation { done in
      queue.async { done.resume(returning: encoded(image)) }
    }
  }

  private static func encoded(_ image: CGImage) -> String? {
    let scale = min(1, longSide / CGFloat(max(image.width, image.height)))
    let width = Int((CGFloat(image.width) * scale).rounded())
    let height = Int((CGFloat(image.height) * scale).rounded())
    guard
      let context = CGContext(
        data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
        space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
    else { return nil }
    context.interpolationQuality = .high
    context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
    guard let small = context.makeImage() else { return nil }
    for quality in stride(from: 0.7, to: 0, by: -0.15) {
      guard let data = UIImage(cgImage: small).jpegData(compressionQuality: quality) else { return nil }
      if data.count <= maxJpeg { return data.base64EncodedString() }
    }
    return nil
  }
}
