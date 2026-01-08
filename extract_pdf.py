import PyPDF2
import os

pdf_path = r'c:\Users\nscha\Documents\Shape\SHAPE Edited.pdf'
output_path = r'c:\Users\nscha\Documents\Shape\SHAPE_Edited_extracted.txt'

try:
    with open(pdf_path, 'rb') as file:
        reader = PyPDF2.PdfReader(file)
        text = ""
        for page_num in range(len(reader.pages)):
            page = reader.pages[page_num]
            text += f"--- Page {page_num + 1} ---\n"
            text += page.extract_text() + "\n\n"
        
    with open(output_path, 'w', encoding='utf-8') as f:
        f.write(text)
    print(f"Successfully extracted text to {output_path}")
except Exception as e:
    print(f"Error: {e}")
