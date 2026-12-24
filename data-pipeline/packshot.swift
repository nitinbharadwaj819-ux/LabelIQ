// packshot <in> <out.avif|.jpg> <size> [quality 0-1]: cut the product out of a photo with Vision subject lifting
// and centre it on a white square. Prints: instances, coverage, bbox and whether it touches the edge.
import Foundation
import Vision
import CoreImage
import ImageIO
import UniformTypeIdentifiers

let args = CommandLine.arguments
let input = URL(fileURLWithPath: args[1]), output = URL(fileURLWithPath: args[2])
let size = CGFloat(Double(args[3]) ?? 600)
let quality = args.count > 4 ? (Double(args[4]) ?? 0.6) : 0.6
let format = output.pathExtension.lowercased() == "avif" ? UTType("public.avif")! : UTType.jpeg

guard let source = CIImage(contentsOf: input, options: [.applyOrientationProperty: true]) else { print("ERR load"); exit(1) }
let image = source.transformed(by: CGAffineTransform(translationX: -source.extent.minX, y: -source.extent.minY))
let handler = VNImageRequestHandler(ciImage: image)
let request = VNGenerateForegroundInstanceMaskRequest()
do { try handler.perform([request]) } catch { print("ERR vision \(error)"); exit(1) }
guard let result = request.results?.first, !result.allInstances.isEmpty else { print("NOSUBJECT"); exit(2) }

// Largest instance only (drops a separate hand or background object)
func maskBuffer(_ set: IndexSet) -> CVPixelBuffer? { try? result.generateScaledMaskForImage(forInstances: set, from: handler) }
func stats(_ buf: CVPixelBuffer) -> (cover: Double, box: CGRect) {
    CVPixelBufferLockBaseAddress(buf, .readOnly); defer { CVPixelBufferUnlockBaseAddress(buf, .readOnly) }
    let w = CVPixelBufferGetWidth(buf), h = CVPixelBufferGetHeight(buf), row = CVPixelBufferGetBytesPerRow(buf)
    let base = CVPixelBufferGetBaseAddress(buf)!
    var n = 0, minX = w, minY = h, maxX = -1, maxY = -1
    for y in stride(from: 0, to: h, by: 2) {
        let p = base.advanced(by: y * row).assumingMemoryBound(to: Float32.self)
        for x in stride(from: 0, to: w, by: 2) where p[x] > 0.5 {
            n += 1; minX = min(minX, x); maxX = max(maxX, x); minY = min(minY, y); maxY = max(maxY, y)
        }
    }
    let cover = Double(n * 4) / Double(w * h)
    return (cover, maxX < 0 ? .zero : CGRect(x: minX, y: minY, width: maxX - minX + 2, height: maxY - minY + 2))
}
var best: (Int, Double) = (-1, 0)
for i in result.allInstances { if let b = maskBuffer(IndexSet(integer: i)) { let c = stats(b).cover; if c > best.1 { best = (i, c) } } }
guard best.0 >= 0, let buf = maskBuffer(IndexSet(integer: best.0)) else { print("NOSUBJECT"); exit(2) }
let (cover, boxTop) = stats(buf)
let W = image.extent.width, H = image.extent.height
// pixel buffer rows run top-down; CoreImage y runs bottom-up
let box = CGRect(x: boxTop.minX, y: H - boxTop.maxY, width: boxTop.width, height: boxTop.height)
let edge = boxTop.minX <= 2 || boxTop.minY <= 2 || boxTop.maxX >= W - 2 || boxTop.maxY >= H - 2

let mask = CIImage(cvPixelBuffer: buf)
let white = CIImage(color: .white).cropped(to: image.extent)
let blend = CIFilter(name: "CIBlendWithMask", parameters: [kCIInputImageKey: image, kCIInputBackgroundImageKey: white, kCIInputMaskImageKey: mask])!.outputImage!
let cropped = blend.cropped(to: box).transformed(by: CGAffineTransform(translationX: -box.minX, y: -box.minY))
let scale = min(size * 0.86 / box.width, size * 0.86 / box.height)
let placed = cropped.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
let canvas = placed.transformed(by: CGAffineTransform(translationX: (size - box.width * scale) / 2, y: (size - box.height * scale) / 2))
    .composited(over: CIImage(color: .white).cropped(to: CGRect(x: 0, y: 0, width: size, height: size)))
let ctx = CIContext()
guard let cg = ctx.createCGImage(canvas, from: CGRect(x: 0, y: 0, width: size, height: size)),
      let dest = CGImageDestinationCreateWithURL(output as CFURL, format.identifier as CFString, 1, nil) else { print("ERR write"); exit(1) }
CGImageDestinationAddImage(dest, cg, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
CGImageDestinationFinalize(dest)
print(String(format: "OK instances=%d cover=%.3f box=%.2fx%.2f edge=%@ upscale=%.2f", result.allInstances.count, cover, box.width / W, box.height / H, edge ? "yes" : "no", scale))
