import Quartz
import UniformTypeIdentifiers

private func selectedPages(_ selection: String, count: Int) throws -> IndexSet {
    if selection.isEmpty { return IndexSet(integersIn: 0..<count) }
    var pages = IndexSet()
    for part in selection.split(separator: ",", omittingEmptySubsequences: false) {
        let bounds = part.split(separator: "-", omittingEmptySubsequences: false)
        guard bounds.count <= 2, let first = Int(bounds[0]), let last = Int(bounds[bounds.count - 1]),
              first > 0, first <= last, last <= count else { throw PDFError.invalidPages }
        pages.insert(integersIn: (first - 1)..<last)
    }
    return pages
}

func exportPDF(source: URL, directory: URL, format: String, dpi: Int, selection: String) throws {
    let document = try openPDF(source)
    let indices = try selectedPages(selection, count: document.pageCount)
    if format == "txt" {
        var pages = [String]()
        for index in indices {
            guard let page = document.page(at: index) else { throw PDFError.unreadable }
            pages.append(page.string ?? "")
        }
        let text = pages.joined(separator: "\n\n")
        guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { throw PDFError.noText }
        try Data(text.utf8).write(to: directory.appendingPathComponent("document.txt"), options: .withoutOverwriting)
        return
    }

    let type: UTType
    switch format {
    case "heic": type = .heic
    case "jpg": type = .jpeg
    case "png": type = .png
    case "tiff": type = .tiff
    default: throw PDFError.unreadable
    }
    let scale = CGFloat(dpi) / 72
    for index in indices {
        try autoreleasepool {
            guard let page = document.page(at: index), let ref = page.pageRef else { throw PDFError.unreadable }
            let box = ref.getBoxRect(.cropBox)
            let rotated = ref.rotationAngle % 180 != 0
            // Bound allocations for oversized pages.
            let width = ceil((rotated ? box.height : box.width) * CGFloat(dpi) / 72)
            let height = ceil((rotated ? box.width : box.height) * CGFloat(dpi) / 72)
            guard width >= 1, height >= 1, width * height <= 40_000_000 else { throw PDFError.pageTooLarge }
            guard let context = CGContext(data: nil, width: Int(width), height: Int(height), bitsPerComponent: 8,
                                          bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                                          bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { throw PDFError.unreadable }
            let rect = CGRect(x: 0, y: 0, width: width, height: height)
            context.setFillColor(gray: 1, alpha: 1)
            context.fill(rect)
            context.scaleBy(x: scale, y: scale)
            let pageRect = CGRect(x: 0, y: 0, width: width / scale, height: height / scale)
            context.concatenate(ref.getDrawingTransform(.cropBox, rect: pageRect, rotate: 0, preserveAspectRatio: true))
            context.drawPDFPage(ref)
            guard let image = context.makeImage() else { throw PDFError.unreadable }
            let name = String(format: "Page-%04d", index + 1) + "." + format
            let url = directory.appendingPathComponent(name)
            let data = NSMutableData()
            guard let destination = CGImageDestinationCreateWithData(data, type.identifier as CFString, 1, nil)
            else { throw PDFError.encodingFailed }
            let properties: [CFString: Any] = [
                kCGImagePropertyDPIWidth: dpi, kCGImagePropertyDPIHeight: dpi,
                kCGImageDestinationLossyCompressionQuality: 0.9,
            ]
            CGImageDestinationAddImage(destination, image, properties as CFDictionary)
            guard CGImageDestinationFinalize(destination) else { throw PDFError.encodingFailed }
            try (data as Data).write(to: url, options: .withoutOverwriting)
        }
    }
}
