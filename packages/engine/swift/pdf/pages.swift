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
    var number = 1
    func savePart() throws {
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
        }
        page.rotation = (page.rotation + edit.rotation) % 360
        part.insert(page, at: part.pageCount)
    }
    try savePart()
}
