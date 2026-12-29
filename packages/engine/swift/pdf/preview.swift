import Quartz

func previewPage(source: URL, index: Int) throws {
    var metadata: [String: Any] = [:]
    let document: PDFDocument
    if source.pathExtension.lowercased() == "pdf" {
        guard let pdf = PDFDocument(url: source), !pdf.isEncrypted else { throw PDFError.unreadable }
        document = pdf
    } else {
        guard let input = CGImageSourceCreateWithURL(source as CFURL, nil),
              let properties = CGImageSourceCopyPropertiesAtIndex(input, 0, nil) as? [CFString: Any],
              let width = properties[kCGImagePropertyPixelWidth] as? Int,
              let height = properties[kCGImagePropertyPixelHeight] as? Int else { throw PDFError.invalidImage }
        let swapped = (properties[kCGImagePropertyOrientation] as? Int ?? 1) >= 5
        metadata["pixels"] = ["width": swapped ? height : width, "height": swapped ? width : height]
        document = PDFDocument()
        document.insert(try imagePage(source), at: 0)
    }
    guard index < document.pageCount, let page = document.page(at: index) else { throw PDFError.unreadable }
    let thumbnail = page.thumbnail(of: NSSize(width: 520, height: 680), for: .mediaBox)
    guard let data = thumbnail.tiffRepresentation, let bitmap = NSBitmapImageRep(data: data),
          let jpeg = bitmap.representation(using: .jpeg, properties: [.compressionFactor: 0.85])
    else { throw PDFError.unreadable }
    metadata["pages"] = document.pageCount
    metadata["jpeg"] = jpeg.base64EncodedString()
    let result = try JSONSerialization.data(withJSONObject: metadata)
    FileHandle.standardOutput.write(result)
}
