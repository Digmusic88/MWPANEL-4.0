import React, { useEffect, useState } from 'react';
import lessonsApi from '../../services/lessonsApi';

interface WorkspaceHeaderImageProps {
  workspaceId: string;
  alt: string;
  className?: string;
}

const WorkspaceHeaderImage: React.FC<WorkspaceHeaderImageProps> = ({ workspaceId, alt, className }) => {
  const [source, setSource] = useState<string>();

  useEffect(() => {
    let active = true;
    let objectUrl: string | undefined;
    lessonsApi.workspace.getHeaderBlob(workspaceId)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setSource(objectUrl);
      })
      .catch(() => setSource(undefined));
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [workspaceId]);

  if (!source) return null;
  return <img src={source} alt={alt} className={className} />;
};

export default WorkspaceHeaderImage;
