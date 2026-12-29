import Quartz
import UniformTypeIdentifiers

func mergePDF(sources: [URL], output: URL) throws {
    let merged = PDFDocument()
    let bookmarks = PDFOutline()
    for source in sources {
        if source.pathExtension.lowercased() == "pdf" {
            let document = try openPDF(source)
            if let root = document.outlineRoot {
                try copyBookmarks(root, to: bookmarks)
            }
            for index in 0..<document.pageCount {
                guard let page = document.page(at: index) else { throw PDFError.unreadable }
                merged.insert(page, at: merged.pageCount)
            }
        } else {
            merged.insert(try imagePage(source), at: merged.pageCount)
        }
    }
    if bookmarks.numberOfChildren > 0 { merged.outlineRoot = bookmarks }
    guard let data = merged.dataRepresentation() else { throw PDFError.unreadable }
    try writePDF(data, pages: merged.pageCount, to: output)
}

// Resolve destinations while the source still owns its pages.
func copyBookmarks(_ root: PDFOutline, to parent: PDFOutline, depth: Int = 0,
                   mapPage: (PDFPage) -> PDFPage? = { $0 }) throws {
    guard depth < 128 else { throw PDFError.unreadable }
    for index in 0..<root.numberOfChildren {
        guard let item = root.child(at: index) else { throw PDFError.unreadable }
        let bookmark = PDFOutline()
        bookmark.label = item.label
        if let destination = item.destination, let source = destination.page, let page = mapPage(source) {
            let updated = PDFDestination(page: page, at: destination.point)
            updated.zoom = destination.zoom
            bookmark.destination = updated
        }
        try copyBookmarks(item, to: bookmark, depth: depth + 1, mapPage: mapPage)
        if bookmark.destination != nil || bookmark.numberOfChildren > 0 || item.destination == nil {
            parent.insertChild(bookmark, at: parent.numberOfChildren)
        }
    }
}

func imagePage(_ source: URL) throws -> PDFPage {
    // Require one still image. Never silently discard frames or rasterize a disguised PDF.
    guard let input = CGImageSourceCreateWithURL(source as CFURL, nil),
          let type = CGImageSourceGetType(input), UTType(type as String)?.conforms(to: .image) == true,
          CGImageSourceGetCount(input) == 1,
          let image = NSImage(contentsOf: source), let page = PDFPage(image: image)
    else { throw PDFError.invalidImage }
    return page
}
