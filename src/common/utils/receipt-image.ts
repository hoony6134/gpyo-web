import { downloadBlob } from './download';
import { formatReceipt } from './format';

/** 검증 코드를 그림 파일로 저장한다. 이 기기 안에서 그리고, 어디로도 보내지 않는다. */
export async function saveReceiptImage(title: string, receipt: string): Promise<void> {
  const scale = 2;
  const w = 720;
  const h = 420;
  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('이 브라우저에서는 그림으로 저장할 수 없어요.');
  ctx.scale(scale, scale);
  const font = (weight: number, size: number) =>
    `${weight} ${size}px 'Pretendard Variable', Pretendard, sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#5A6270';
  ctx.font = font(600, 22);
  ctx.fillText('전자투표시스템 검증 코드', 48, 76);
  ctx.fillStyle = '#171A1F';
  ctx.font = font(700, 30);
  ctx.fillText(title.length > 24 ? `${title.slice(0, 23)}…` : title, 48, 124);
  ctx.font = font(600, 30);
  const groups = formatReceipt(receipt).split('-');
  for (let line = 0; line * 4 < groups.length; line++)
    ctx.fillText(groups.slice(line * 4, line * 4 + 4).join('-'), 48, 200 + line * 46);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('그림을 만들지 못했어요.');
  downloadBlob('gpyo-receipt.png', blob);
}
