import { HSE_KINDS, HSE_STATUSES, opsHseSchema, type HseKind, type HseStatus } from "@eu/forestry/mobile";
import { colors } from "@eu/core/tokens";
import { useState } from "react";
import { View } from "react-native";
import { saveErrorKey } from "../../errors";
import { useT } from "../../i18n";
import type { Session } from "../../session";
import { Button, Card, DateField, Field, Header, Notice, Page, Section, Segmented, useDialog, useLeaveGuard } from "../../ui";
import { localToday } from "../location";
import { OPS_SCOPE } from "./data";

/** Record a chemical used, a challenge, an incident or a corrective action. No names: say what happened. */
export function HseForm({ session, day, onDone }: { session: Session; day: string; onDone: (msg: string | null) => void }) {
  const t = useT();
  const { ask, node: dialog } = useDialog();
  const [occurredOn, setOccurredOn] = useState(day);
  const [kind, setKind] = useState<HseKind>("chemical");
  const [status, setStatus] = useState<HseStatus>("recorded");
  const [item, setItem] = useState("");
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState("L");
  const [where, setWhere] = useState("");
  const [details, setDetails] = useState("");
  const [nextStep, setNextStep] = useState("");
  const [itemError, setItemError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const dirty = !!item.trim() || !!details.trim() || !!quantity.trim();
  const back = useLeaveGuard(dirty, () => onDone(null), ask);

  const save = async () => {
    if (saving) return;
    if (!item.trim()) return setItemError(t("forestry.ops.m.need_item"));
    const q = quantity.trim() ? Number(quantity.replace(/\s/g, "").replace(",", ".")) : null;
    const parsed = opsHseSchema.safeParse({
      occurredOn, kind, status, item: item.trim(), quantity: q, unit: q == null ? null : unit.trim() || null,
      locationText: where.trim() || null, details: details.trim() || null, nextStep: nextStep.trim() || null,
    });
    if (!parsed.success) return setError(t("forestry.ops.m.invalid"));
    setSaving(true);
    try {
      await session.client.create("forestry.ops_hse", OPS_SCOPE, parsed.data);
      await session.localSaved();
      void session.syncNow();
      onDone(t("forestry.ops.m.hse_saved"));
    } catch (e) {
      setError(t(saveErrorKey(e)));
      setSaving(false);
    }
  };

  return (
    <Page
      header={<Header title={t("forestry.ops.m.hse_new")} onBack={back} backLabel={t("forestry.ops.m.back")} accent={colors.gcOrange} />}
      footer={<Button icon="check" label={t("forestry.ops.m.save")} onPress={() => void save()} busy={saving} flex={1} />}
    >
      {dialog}
      {error && <Notice tone="critical">{error}</Notice>}
      <Section title={t("forestry.ops.hse.kind_label")}>
        <Segmented options={HSE_KINDS.map((k) => ({ value: k, label: t(`forestry.ops.hse.kind.${k}`) }))} value={kind}
          onChange={(k) => { setKind(k); setStatus(k === "chemical" ? "recorded" : "open"); }} columns={2} small />
      </Section>
      <DateField label={t("forestry.ops.col.date")} value={occurredOn} onChange={setOccurredOn} max={localToday()} todayLabel={t("app.today")} yesterdayLabel={t("app.yesterday")} />
      <Card>
        <Field label={t("forestry.ops.hse.item")} value={item} onChangeText={(v) => { setItem(v); setItemError(null); }} maxLength={160} error={itemError} />
        {kind === "chemical" && (
          <View style={{ flexDirection: "row", gap: 12 }}>
            <View style={{ flex: 2 }}><Field label={t("forestry.ops.col.quantity")} value={quantity} onChangeText={setQuantity} keyboardType="decimal-pad" /></View>
            <View style={{ flex: 1 }}><Field label={t("forestry.ops.hse.unit")} value={unit} onChangeText={setUnit} maxLength={20} /></View>
          </View>
        )}
        <Field label={t("forestry.ops.m.where")} value={where} onChangeText={setWhere} maxLength={120} />
        <Field label={t("forestry.ops.hse.details")} value={details} onChangeText={setDetails} maxLength={2000} multiline />
        {kind !== "chemical" && <Field label={t("forestry.ops.hse.next_step")} value={nextStep} onChangeText={setNextStep} maxLength={1000} multiline />}
      </Card>
      {kind !== "chemical" && (
        <Section title={t("forestry.ops.hse.status_label")}>
          <Segmented options={HSE_STATUSES.filter((s) => s !== "recorded").map((s) => ({ value: s, label: t(`forestry.ops.hse.status.${s}`) }))} value={status} onChange={setStatus} columns={2} small />
        </Section>
      )}
    </Page>
  );
}
