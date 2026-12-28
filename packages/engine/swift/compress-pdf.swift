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

func contains(_ dictionary: CGPDFDictionaryRef, _ key: String) -> Bool {
    var object: CGPDFObjectRef?
    return CGPDFDictionaryGetObject(dictionary, key, &object)
}

func compress() throws -> Int32 {
    let args = CommandLine.arguments
    guard args.count == 4 else { return 1 }
    let source = URL(fileURLWithPath: args[1])
    let output = URL(fileURLWithPath: args[2])
    let limit = Int(args[3])
    let preset = Preset(rawValue: args[3])
    guard preset != nil || (limit ?? 0) > 0 else { return 1 }
    guard let pdf = CGPDFDocument(source as CFURL) else { return 2 }
    if pdf.isEncrypted { return 3 }
    guard let catalog = pdf.catalog, pdf.numberOfPages > 0 else { return 2 }
    if contains(catalog, "AcroForm") || contains(catalog, "Perms") { return 4 }
    guard let document = PDFDocument(url: source) else { return 2 }
    for index in 0..<pdf.numberOfPages {
        guard let page = document.page(at: index) else { return 2 }
        if page.annotations.contains(where: { $0.type == "Widget" }) { return 4 }
    }

    guard let size = try source.resourceValues(forKeys: [.fileSizeKey]).fileSize else { return 2 }
    if let limit, size <= limit {
        try FileManager.default.copyItem(at: source, to: output)
        return 0
    }

    // Always try the original document, in descending quality order.
    for candidate in preset.map({ [$0] }) ?? Preset.allCases {
        let status: Int32 = try autoreleasepool {
            guard let filter = candidate.filter(),
                  let data = document.dataRepresentation(options: [PDFDocumentWriteOption(rawValue: "QuartzFilter"): filter])
            else { return 1 }
            if let limit, data.count > limit { return 5 }
            if data.count >= size {
                try FileManager.default.copyItem(at: source, to: output)
            } else {
                guard let provider = CGDataProvider(data: data as CFData), let result = CGPDFDocument(provider),
                      result.numberOfPages == pdf.numberOfPages else { return 1 }
                try data.write(to: output, options: .withoutOverwriting)
            }
            return 0
        }
        if status != 5 { return status }
    }
    return 5
}

do { exit(try compress()) } catch { exit(1) }
