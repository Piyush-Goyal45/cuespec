export interface FieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  mono?: boolean;
  placeholder?: string;
}

export interface SelectProps {
  label: string;
  value: string;
  options: readonly string[];
  onChange: (value: string) => void;
}

export interface ExpectedEditorProps {
  value: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
}
