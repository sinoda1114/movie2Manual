import { Document, Packer, Paragraph, TextRun, ImageRun, HeadingLevel, AlignmentType } from "docx";
import { saveAs } from "file-saver";
import { GeneratedManual, FrameData } from '../types';

// A4 の本文に収まる大きさ (px)
const MAX_IMAGE_WIDTH = 500;
const MAX_IMAGE_HEIGHT = 600;

export const fitImage = ({ width, height }: { width: number; height: number }) => {
  const scale = Math.min(MAX_IMAGE_WIDTH / width, MAX_IMAGE_HEIGHT / height);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
};

export const toFileName = (title: string) =>
  `${title.trim().replace(/[\s\\/:*?"<>|]+/g, '_') || 'manual'}_manual.docx`;

const toTextRuns = (text: string) =>
  text.split('\n').map((line, i) => new TextRun({ text: line, break: i === 0 ? 0 : 1 }));

const toBytes = (dataUrl: string) =>
  Uint8Array.from(atob(dataUrl.split(',')[1]), (char) => char.charCodeAt(0));

export const createManualDocument = (manual: GeneratedManual, frames: FrameData[]) => {
  const children = [
    new Paragraph({
      text: manual.title,
      heading: HeadingLevel.TITLE,
      alignment: AlignmentType.CENTER,
      spacing: { after: 300 },
    }),
    new Paragraph({
      children: [new TextRun({ text: "概要: ", bold: true }), ...toTextRuns(manual.overview)],
      spacing: { after: 400 },
    }),
  ];

  manual.steps.forEach((step, index) => {
    children.push(
      new Paragraph({
        text: `手順 ${index + 1}: ${step.title}`,
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 200, after: 100 },
      })
    );

    const frame = frames[step.frameIndex];
    if (frame) {
      children.push(
        new Paragraph({
          children: [
            new ImageRun({ type: 'jpg', data: toBytes(frame.dataUrl), transformation: fitImage(frame) }),
          ],
          spacing: { after: 100 },
        })
      );
    }

    children.push(new Paragraph({ children: toTextRuns(step.description), spacing: { after: 300 } }));
  });

  return new Document({ sections: [{ children }] });
};

export const exportToWord = async (manual: GeneratedManual, frames: FrameData[]) => {
  saveAs(await Packer.toBlob(createManualDocument(manual, frames)), toFileName(manual.title));
};
