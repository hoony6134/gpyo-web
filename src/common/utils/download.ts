/** 브라우저에서 만든 내용을 파일로 내려받는다. 서버로는 아무것도 보내지 않는다. */
export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const downloadText = (filename: string, text: string, type = 'application/json') =>
  downloadBlob(filename, new Blob([text], { type }));
