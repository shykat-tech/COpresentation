import { CodesignMark } from './CodesignMark';

/** The app's sign: COdesign's own logo and the product's name (CSS .brand, 62-app-pages.css). */
export function ProductMark() {
  return (
    <span className="brand">
      <CodesignMark size={18} className="brand-mark" />
      <span className="wordmark">COpresentation</span>
    </span>
  );
}
