import type { JSX } from "@solidjs/web";
import { For, Match, Switch } from "solid-js";
import { useLocale } from "@/store/LocaleContext.tsx";
import type { Member, TemplateItem, WorshipItem } from "@/types/bulletin.ts";
import { getTemplateItem } from "@/utils/bulletin.ts";
import styles from "../editorFields.module.css";
import { MemberSelect } from "./MemberSelect.tsx";

interface WorshipInputProps {
  item: WorshipItem;
  index: number;
  template: TemplateItem[] | undefined;
  members: Member[] | undefined;
  onUpdateDetails: (index: number, value: string) => void;
  onUpdateFieldValue: (index: number, key: string, value: string) => void;
}

export function WorshipInput(props: WorshipInputProps): JSX.Element {
  const { t } = useLocale();
  const tmpl = () => getTemplateItem(props.template, props.item.type);
  const inputType = () => tmpl()?.inputType ?? "text";
  // Placeholder hints for the default template's keys; other keys get none
  const hint = (key: string) => {
    if (key.startsWith("hymn")) return t("bulletinForm.hymnPlaceholder");
    if (key === "reading" || key === "scripture")
      return t("bulletinForm.scripturePlaceholder");
    if (key === "title") return t("bulletinForm.sermonTitlePlaceholder");
    return undefined;
  };

  return (
    <Switch
      fallback={
        <input
          type="text"
          class={styles.input}
          placeholder={hint(props.item.type)}
          value={props.item.details ?? ""}
          onInput={(e) =>
            props.onUpdateDetails(props.index, e.currentTarget.value)
          }
        />
      }
    >
      <Match when={(tmpl()?.fields?.length ?? 0) > 0}>
        <div class={styles.compoundFields}>
          <For each={tmpl()?.fields ?? []}>
            {(field) => {
              if (field.inputType === "none") return null;
              const fieldId = () => `worship-field-${props.index}-${field.key}`;
              if (field.inputType === "member") {
                return (
                  <div class={styles.field}>
                    <label for={fieldId()} class={styles.fieldCaption}>
                      {field.label}
                    </label>
                    <MemberSelect
                      id={fieldId()}
                      value={props.item.fieldValues?.[field.key]}
                      members={props.members}
                      role={field.role}
                      placeholder={t("bulletinForm.selectMember")}
                      onChange={(val) =>
                        props.onUpdateFieldValue(props.index, field.key, val)
                      }
                    />
                  </div>
                );
              }
              return (
                <div class={styles.field}>
                  <label for={fieldId()} class={styles.fieldCaption}>
                    {field.label}
                  </label>
                  <input
                    id={fieldId()}
                    type="text"
                    class={styles.input}
                    placeholder={hint(field.key)}
                    value={props.item.fieldValues?.[field.key] ?? ""}
                    onInput={(e) =>
                      props.onUpdateFieldValue(
                        props.index,
                        field.key,
                        e.currentTarget.value,
                      )
                    }
                  />
                </div>
              );
            }}
          </For>
        </div>
      </Match>
      {/* None type: no input needed */}
      <Match when={inputType() === "none"}>{null}</Match>
      <Match when={inputType() === "member"}>
        <MemberSelect
          value={props.item.details}
          members={props.members}
          role={tmpl()?.role}
          placeholder={t("bulletinForm.selectMember")}
          onChange={(val) => props.onUpdateDetails(props.index, val)}
        />
      </Match>
    </Switch>
  );
}
