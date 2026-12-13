"""Regenerate the fillable and printable inventory with Python, ReportLab and Node."""
import json
import subprocess
from pathlib import Path

from reportlab.lib.colors import HexColor, black, transparent, white
from reportlab.lib.utils import simpleSplit
from reportlab.pdfbase.acroform import AcroForm
from reportlab.pdfbase.pdfdoc import PDFArray, PDFDictionary, PDFString
from reportlab.pdfgen.canvas import Canvas
from reportlab.pdfgen.pathobject import PDFPathObject


class InventoryForm(AcroForm):
    def name_field(self, x, y, width):
        # One logical field with a widget on each page, so a typed name prints on all eight.
        self.textfield(name="participantName", tooltip="Your name (optional)", maxlen=80,
                       x=x, y=y, width=width, height=18, fillColor=white,
                       borderWidth=0, textColor=black)
        widget_ref = self.fields.pop()
        widget = self.canv._doc.idToObject[widget_ref.name].dict
        field = {key: widget.pop(key) for key in ("T", "TU", "FT", "Ff", "V", "DV", "DA", "MaxLen")}
        if not hasattr(self, "name_widgets"):
            field["DA"] = PDFString("/Helv 0 Tf 0 g")  # Auto-size long names.
            self.name_widgets = PDFArray([])
            self.name_ref = self.getRef(PDFDictionary(dict(field, Kids=self.name_widgets)))
            self.fields.append(self.name_ref)
        widget["Parent"] = self.name_ref
        self.name_widgets.sequence.append(widget_ref)

    # The page already draws the scanner rims. Only paint a selected dot,
    # leaving the rest of the larger touch target transparent.
    def checkboxAP(self, key, value, *, size, textColor, **kwargs):
        stream = "q Q"
        if value != "Off":
            dot = PDFPathObject()
            # Lower the mark slightly inside the fixed scanner rim (PDF y increases up).
            dot.circle(size/2, size/2 - 0.35, layout["radius"] - 1.2)
            stream = f"q {self.streamFillColor(textColor)} {dot.getCode()} f Q"
        return self.makeStream(size, size, stream)


root = Path(__file__).resolve().parent
layout = json.loads(subprocess.check_output([
    "node", "--input-type=module", "-e",
    "import {layout} from './paper-layout.mjs'; console.log(JSON.stringify(layout))"
], cwd=root))
output = root / "output/pdf/SHAPE-inventory.pdf"
output.parent.mkdir(parents=True, exist_ok=True)
w, h = layout["width"], layout["height"]
c = Canvas(str(output), pagesize=(w, h), invariant=True)
form = InventoryForm(c)
c.setCatalogEntry("AcroForm", form)
c.setTitle("SHAPE | Spiritual Gifts Inventory")
c.setAuthor("SHAPE")
c.setSubject(layout["revision"])
forest, ink, green, muted = "#173D30", "#202B24", "#285541", "#44594E"
bold, sans, serif = "Helvetica-Bold", "Helvetica", "Times-Roman"
button_size = 20


def label(x, y, value, size, font=sans, color=ink, right=False):
    c.setFillColor(HexColor(color))
    c.setFont(font, size)
    (c.drawRightString if right else c.drawString)(x, h-y, value)


def rule(y, color="#BCCBC2", weight=0.55):
    c.setStrokeColor(HexColor(color))
    c.setLineWidth(weight)
    c.line(33, h-y, w-33, h-y)


for page in layout["pages"]:
    rows = page["rows"]
    inset, side = layout["inset"], layout["marker"]
    c.setFillColorRGB(0, 0, 0)
    for x in (inset, w-inset):
        for y in (inset, h-inset):
            c.rect(x-side/2, h-y-side/2, side, side, stroke=0, fill=1)
    bar = layout["barcode"]
    for i, bit in enumerate(page["code"]):
        if bit == "1":
            c.rect(bar["x"] + i*bar["step"], h-bar["y"]-5, bar["step"], 10, stroke=0, fill=1)
    label(52, 37, "S H A P E", 11, bold, forest)
    label(120, 37, "Name", 10, bold, green)
    form.name_field(152, h-39, 202)
    c.setStrokeColor(HexColor(muted))
    c.setLineWidth(0.6)
    c.line(152, h-40, 354, h-40)
    label(33, 66, "Spiritual Gifts Inventory", 26, serif, forest)
    label(579, 54, f'Page {page["number"]} of {len(layout["pages"])}', 11, bold, green, True)
    label(579, 68, f'Questions {rows[0]["number"]}–{rows[-1]["number"]}', 10, sans, muted, True)
    rule(75, "#B28B4E", 1.35)
    instructions = [
        "Think about the past year for experiences and feedback. Rate your interest based on how you feel now.",
        "Choose Unsure if you had too little opportunity or feedback. Leave the row blank to skip a question.",
        "On a device, select one circle per row and save a copy. On paper, fill each chosen circle with dark ink."
    ]
    for n, line in enumerate(instructions):
        font = bold if n == 2 else sans
        assert c.stringWidth(line, font, 10) < w - 66
        label(33, 88 + 12*n, line, 10, font)
    rule(layout["rowsTop"], green, 1)
    for row in rows:
        y = row["y"]
        lines = simpleSplit(row["text"], sans, 11.3, 519)
        assert len(lines) <= 2
        baseline = y - (24 if len(lines) == 2 else 18)
        label(51, baseline, str(row["number"]) + ".", 11, bold, green, True)
        for n, line in enumerate(lines):
            label(59, baseline + n*12.6, line, 11.3)
        c.setStrokeColor(HexColor("#384C40"))
        c.setLineWidth(0.9)
        columns = layout["columns"]
        tooltip = f'{row["number"]}. {row["text"]}'.replace("’", "'")
        for i, (value, option) in enumerate(layout["choices"][row["type"]]):
            x = columns[i]
            c.circle(x, h-y, layout["radius"])
            form.radio(
                name=row["key"], value=value, fieldFlags="radio", tooltip=tooltip,
                x=x-button_size/2, y=h-y-button_size/2, size=button_size,
                borderColor=transparent, borderWidth=0, fillColor=transparent,
                textColor=black, annotationFlags="print",
            )
            assert x + 10 + c.stringWidth(option, sans, 9.5) < (columns+[590])[i+1]-8
            label(x+10, y+3.2, option, 9.5, sans, muted)
        rule(y+14)
    if page["number"] == 1:
        label(52, 747, "Workshop copies share a results summary with designated leaders. For private results, upload your pages in SHAPE.", 8.5, sans, muted)
        c.rect(52, h-758, 7, 7, stroke=1, fill=0)
        label(64, 758, "Keep my workshop results private", 8.5, bold, ink)
        label(52, 772, "For scanning, lay each page flat and include all four black squares in the photo.", 8.5, sans, muted)
    else:
        label(52, 762, "For scanning, lay each page flat and include all four black squares in the photo.", 9.5, sans, muted)
    label(560, 762, "shape.didactech.app", 9.5, bold, green, True)
    c.showPage()
c.save()
print(output)
