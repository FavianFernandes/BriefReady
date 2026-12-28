import { useEffect, useState } from "react";
import { Image as ImageIcon } from "lucide-react";
import { fetchProjectImage, isSafeHttpUrl, isPrivateAssetValue } from "../../services/portalApi";

export default function PrivateImage({ projectId, token, value, alt, className = "" }) {
  const [image, setImage] = useState(null);
  const cleanVal = String(value || "").trim();
  const isAsset = isPrivateAssetValue(cleanVal);
  const isDirectSafe = !isAsset && isSafeHttpUrl(cleanVal);
  const current=image?.value===cleanVal && image.projectId===projectId && image.token===token;
  const error=isAsset && (!projectId||!token||(current&&image.failed));
  const src=isDirectSafe?cleanVal:current?image.url:"";
  useEffect(() => {
    if (!isAsset||!projectId||!token)return;
    const controller = new AbortController();
    let objectUrl = "";


    const imageId = cleanVal.slice("asset:".length);
    fetchProjectImage(projectId, token, imageId, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setImage({url:objectUrl,projectId,token,value:cleanVal});
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setImage({failed:true,projectId,token,value:cleanVal});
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

  return <img referrerPolicy="no-referrer" src={src} alt={alt || "Project reference"} className={className} />;
}
