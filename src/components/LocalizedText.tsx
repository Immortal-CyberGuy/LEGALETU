import React, { useEffect, useState } from 'react';
import { useTranslation } from '../contexts/TranslationContext';

const LocalizedText: React.FC<{ text: string }> = ({ text }) => {
  const { t } = useTranslation();
  const [translated, setTranslated] = useState(text);
  useEffect(() => {
    let active = true;
    setTranslated(text);
    t(text).then(result => { if (active) setTranslated(result); });
    return () => { active = false; };
  }, [text, t]);
  return <>{translated}</>;
};

export default LocalizedText;
