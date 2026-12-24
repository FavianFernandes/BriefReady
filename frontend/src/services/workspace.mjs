
export function workspace(base, id, token) {
  const root = new URL(
    "/api/projects/" + encodeURIComponent(id),
    base
  );

  async function request(path, body, signal, binary = false) {
    const headers = {
      Authorization: `Bearer ${token}`,
    };

    const opts = {
      headers,
      signal,
      cache: "no-store",
    };

    if (body !== undefined) {
      opts.method = "POST";
      headers["Content-Type"] =
        body instanceof Blob ? body.type : "application/json";
      opts.body =
        body instanceof Blob ? body : JSON.stringify(body);
    }

    const res = await fetch(root.href + path, opts);

    if (!res.ok) {
      const detail = (await res.json().catch(() => ({}))).detail;
      throw new Error(
        typeof detail === "string"
          ? detail
          : `Request failed (${res.status})`
      );
    }

    return binary ? res.blob() : res.json();
  }

  return {
    upload: (file, label, revision) =>
      request(
        "/images?" +
          new URLSearchParams({
            label,
            expected_revision: String(revision),
          }),
        file
      ),

    image: (value, signal) => {
      if (!/^asset:[a-f0-9]{32}$/.test(value)) {
        throw Error("Invalid private image");
      }

      return request(
        "/images/" + value.slice(6),
        undefined,
        signal,
        true
      );
    },
  };
}
