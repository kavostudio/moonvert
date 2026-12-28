import Quartz

enum PDFError: Int32, Error {
    case unreadable = 2
    case encrypted = 3
    case protected = 4
    case tooLarge = 5
    case invalidImage = 6
    case noText = 7
    case pageTooLarge = 8
    case invalidPages = 9
    case encodingFailed = 10
}

func contains(_ dictionary: CGPDFDictionaryRef, _ key: String) -> Bool {
    var object: CGPDFObjectRef?
    return CGPDFDictionaryGetObject(dictionary, key, &object)
}

func openPDF(_ source: URL) throws -> PDFDocument {
    guard let pdf = CGPDFDocument(source as CFURL) else { throw PDFError.unreadable }
    if pdf.isEncrypted { throw PDFError.encrypted }
    guard let catalog = pdf.catalog, pdf.numberOfPages > 0 else { throw PDFError.unreadable }
    if contains(catalog, "AcroForm") || contains(catalog, "Perms") { throw PDFError.protected }
    guard let document = PDFDocument(url: source) else { throw PDFError.unreadable }
    for index in 0..<pdf.numberOfPages {
        guard let page = document.page(at: index) else { throw PDFError.unreadable }
        if page.annotations.contains(where: { $0.type == "Widget" }) { throw PDFError.protected }
    }

    return document
}

func writePDF(_ data: Data, pages: Int, to output: URL) throws {
    guard let provider = CGDataProvider(data: data as CFData), let result = CGPDFDocument(provider),
          result.numberOfPages == pages else { throw PDFError.unreadable }
    try data.write(to: output, options: .withoutOverwriting)
}
