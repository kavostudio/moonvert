import Quartz

enum Preset: String, CaseIterable {
    case high, balanced, smallest

    var settings: (dpi: Int, quality: Double) {
        switch self {
        case .high: return (200, 0.82)
        case .balanced: return (144, 0.70)
        case .smallest: return (96, 0.55)
        }
    }

    func filter() -> QuartzFilter? {
        let image: [String: Any] = [
            "ImageCompression": "ImageJPEGCompress",
            "Compression Quality": settings.quality,
            "ImageScaleSettings": ["ImageResolution": settings.dpi, "ImageScaleInterpolate": true,
                                   "ImageSizeMax": 2400, "ImageSizeMin": 0] as [String: Any],
        ]
        return QuartzFilter(properties: [
            "Name": rawValue, "FilterType": 1,
            "Domains": ["Applications": true],
            "FilterData": ["ColorSettings": ["ImageSettings": image]],
        ])
    }
}

func compressPDF(source: URL, output: URL, setting: String) throws {
    let document = try openPDF(source)
    let limit = Int(setting)
    let preset = Preset(rawValue: setting)
    guard preset != nil || (limit ?? 0) > 0 else { throw PDFError.unreadable }
    guard let size = try source.resourceValues(forKeys: [.fileSizeKey]).fileSize else { throw PDFError.unreadable }
    if let limit, size <= limit {
        try FileManager.default.copyItem(at: source, to: output)
        return
    }

    // Always try the original document, in descending quality order.
    for candidate in preset.map({ [$0] }) ?? Preset.allCases {
        let fits = try autoreleasepool {
            guard let filter = candidate.filter(),
                  let data = document.dataRepresentation(options: [PDFDocumentWriteOption(rawValue: "QuartzFilter"): filter])
            else { throw PDFError.unreadable }
            if let limit, data.count > limit { return false }
            if data.count >= size {
                try FileManager.default.copyItem(at: source, to: output)
            } else {
                try writePDF(data, pages: document.pageCount, to: output)
            }
            return true
        }
        if fits { return }
    }
    throw PDFError.tooLarge
}
