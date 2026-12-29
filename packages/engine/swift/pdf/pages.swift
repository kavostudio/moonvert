import Quartz

private struct PageEdit: Decodable {
    let index: Int
    let rotation: Int
    let splitBefore: Bool
}

func editPages(source: URL, directory: URL) throws {
    let data = try Data(contentsOf: directory.appendingPathComponent("pages.json"))
    let edits = try JSONDecoder().decode([PageEdit].self, from: data)
    let document = try openPDF(source)
    guard !edits.isEmpty, edits.first?.splitBefore == false,
          Set(edits.map(\.index)).count == edits.count else { throw PDFError.invalidPages }

    var part = PDFDocument()
    var copies: [Int: PDFPage] = [:]
    var number = 1
    func savePart() throws {
        // Resolve navigation only after every destination in this part has a copy.
        func mapped(_ page: PDFPage) -> PDFPage? { copies[document.index(for: page)] }
        if let root = document.outlineRoot {
            let bookmarks = PDFOutline()
            try copyBookmarks(root, to: bookmarks, mapPage: mapped)
            if bookmarks.numberOfChildren > 0 { part.outlineRoot = bookmarks }
        }
        for (index, copy) in copies {
            guard let source = document.page(at: index) else { throw PDFError.unreadable }
            for (original, link) in zip(source.annotations, copy.annotations) {
                guard let destination = original.destination ?? (original.action as? PDFActionGoTo)?.destination else { continue }
                guard let page = destination.page, let target = mapped(page) else {
                    copy.removeAnnotation(link)
                    continue
                }
                let updated = PDFDestination(page: target, at: destination.point)
                updated.zoom = destination.zoom
                link.destination = updated
            }
        }
        guard let data = part.dataRepresentation() else { throw PDFError.unreadable }
        let name = String(format: "Part-%04d.pdf", number)
        try writePDF(data, pages: part.pageCount, to: directory.appendingPathComponent(name))
    }
    for edit in edits {
        guard (0..<document.pageCount).contains(edit.index), [0, 90, 180, 270].contains(edit.rotation),
              let page = document.page(at: edit.index)?.copy() as? PDFPage else { throw PDFError.invalidPages }
        if edit.splitBefore {
            try savePart()
            number += 1
            part = PDFDocument()
            copies.removeAll()
        }
        page.rotation = (page.rotation + edit.rotation) % 360
        copies[edit.index] = page
        part.insert(page, at: part.pageCount)
    }
    try savePart()
}
