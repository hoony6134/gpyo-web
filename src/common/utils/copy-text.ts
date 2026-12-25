/** 클립보드에 글을 넣는다. 브라우저가 막거나 지원하지 않으면 false 를 돌려주고, 화면은 직접 고를 수 있게 글을 보여 줘야 한다. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
