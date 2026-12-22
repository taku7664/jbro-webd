// 포트 0(빈 포트 자동 선택)으로 열 때, 브라우저와 Node fetch가 막는 포트(Fetch 표준 "bad port")를 피한다.
// Windows는 임시 포트 범위가 1024부터인 경우가 있어 6000·6667 같은 포트가 실제로 배정된다.
export const BLOCKED_PORTS = new Set([
  1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080
]);

/** server.listen(port, host)를 감싸 실제 포트를 돌려준다. port가 0이고 막힌 포트를 받으면 닫고 다시 연다. */
export function listenSafe(server, port, host) {
  return new Promise((resolve, reject) => {
    let tries = 0;
    const onError = (e) => reject(e);
    server.once("error", onError);
    const attempt = () => server.listen(port, host, () => {
      const p = server.address().port;
      if (port === 0 && (p < 1024 || BLOCKED_PORTS.has(p)) && ++tries < 20) return server.close(attempt);
      server.off("error", onError);
      resolve(p);
    });
    attempt();
  });
}
