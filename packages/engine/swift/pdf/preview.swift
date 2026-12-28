import Quartz

func previewPage(source: URL, index: Int) throws {
    let document: PDFDocument
    if source.pathExtension.lowercased() == "pdf" {
        guard let pdf = PDFDocument(url: source), !pdf.isEncrypted else { throw PDFError.unreadable }
        document = pdf
    } else {
        document = PDFDocument()
        document.insert(try imagePage(source), at: 0)
    }
    guard index < document.pageCount, let page = document.page(at: index) else { throw PDFError.unreadable }
    let thumbnail = page.thumbnail(of: NSSize(width: 520, height: 680), for: .mediaBox)
    guard let data = thumbnail.tiffRepresentation, let bitmap = NSBitmapImageRep(data: data),
          let jpeg = bitmap.representation(using: .jpeg, properties: [.compressionFactor: 0.85])
    else { throw PDFError.unreadable }
    let result = try JSONSerialization.data(withJSONObject: ["pages": document.pageCount, "jpeg": jpeg.base64EncodedString()])
    FileHandle.standardOutput.write(result)
}
