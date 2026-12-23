import { useEffect, useState } from "react";
import { Image as ImageIcon } from "lucide-react";
import { fetchProjectImage, isSafeHttpUrl } from "../../services/portalApi";

export function isPrivateAssetValue(value) {
  return /^asset:[a-zA-Z0-9_-]+$/.test(String(value || "").trim());
}

export default function PrivateImage({ projectId, token, value, alt, className = "" }) {
  const [src, setSrc] = useState("");
  const [error, setError] = useState(false);

  const cleanVal = String(value || "").trim();
  const isAsset = isPrivateAssetValue(cleanVal);
  const isDirectSafe = !isAsset && isSafeHttpUrl(cleanVal);

  useEffect(() => {
    if (!isAsset) {
      setSrc(isDirectSafe ? cleanVal : "");
      setError(false);
      return;
    }
    if (!projectId || !token) {
      setError(true);
      return;
    }

    const controller = new AbortController();
    let objectUrl = "";
    setError(false);

    const imageId = cleanVal.slice("asset:".length);
    fetchProjectImage(projectId, token, imageId, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError(true);
        }
      });

    return () => {
      controller.abort();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [cleanVal, isAsset, isDirectSafe, projectId, token]);

  if (error || (!isAsset && !isDirectSafe)) {
    return (
      <div className={`iq-img-placeholder ${className}`}>
        <ImageIcon size={20} />
        <span>Preview unavailable</span>
      </div>
    );
  }

  if (!src) {
    return (
      <div className={`iq-img-placeholder loading ${className}`}>
        <span className="portal-spinner small" />
      </div>
    );
  }

  return <img src={src} alt={alt || "Project reference"} className={className} />;
}
