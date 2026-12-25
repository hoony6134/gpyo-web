/**
 * 받침에 맞는 조사를 붙인다. josa('김하늘', '이', '가') → '김하늘이', josa('박바다', '이', '가') → '박바다가'.
 * 한글로 끝나지 않으면(숫자, 영문) 받침을 알 수 없으므로 '이(가)' 처럼 둘 다 적는다.
 */
export function josa(word: string, withFinal: string, withoutFinal: string): string {
  const code = (word.trim().at(-1) ?? '').charCodeAt(0);
  if (!(code >= 0xac00 && code <= 0xd7a3)) return `${word}${withFinal}(${withoutFinal})`;
  return `${word}${(code - 0xac00) % 28 === 0 ? withoutFinal : withFinal}`;
}
