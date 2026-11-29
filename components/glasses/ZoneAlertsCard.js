import { useEffect, useState } from "react";
import { View, StyleSheet } from "react-native";
import * as Haptics from "expo-haptics";
import { useDesign, space } from "../../src/design/index.ts";
import { AppText, Card, ListRow, Skeleton, Toggle } from "../../src/design/components/index.ts";
import { useLanguage } from "../../context/LanguageContext";
import { getDiscreet, getSpokenZones, setDiscreet, setSpokenZone, watches as accountWatches } from "../../src/glasses/glassesAlerts";
import { fetchFacts } from "../../src/glasses/watchFacts";

// Which safe zones are announced on the glasses when a watch leaves them (CLAUDE.md:
// ZONE_EXIT only for zones with alertOnGlasses), and Discreet mode. Stored on this phone.
export function ZoneAlertsCard({ enabled }) {
  const { t } = useLanguage();
  const d = useDesign();
  const [discreet, setDiscreetState] = useState(true);
  const [spoken, setSpoken] = useState({});
  const [groups, setGroups] = useState(null); // [{ watch, zones }]

  useEffect(() => {
    let alive = true;
    (async () => {
      const [d, s, list] = await Promise.all([getDiscreet(), getSpokenZones(), accountWatches()]);
      const loaded = [];
      for (const watch of list) loaded.push({ watch, zones: (await fetchFacts(watch.id)).zones });
      if (!alive) return;
      setDiscreetState(d);
      setSpoken(s);
      setGroups(loaded);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const toggleDiscreet = async (on) => {
    Haptics.selectionAsync().catch(() => {});
    setDiscreetState(on);
    await setDiscreet(on);
  };

  const toggleZone = async (id, on) => {
    Haptics.selectionAsync().catch(() => {});
    setSpoken(await setSpokenZone(id, on));
  };

  const hasZones = groups?.some((g) => g.zones.length > 0);

  return (
    <Card padding={space[4]} radiusSize="xl" style={!enabled ? { opacity: 0.55 } : undefined}>
      <View style={{ paddingHorizontal: space[1] }}>
        <ListRow
          icon="eye-off-outline"
          title={t("glasses.discreet")}
          subtitle={t("glasses.discreetHint")}
          chevron={false}
          accessory={<Toggle label={t("glasses.discreet")} value={discreet} onValueChange={toggleDiscreet} />}
        />
        <View style={[styles.hair, { backgroundColor: d.color.hairline }]} />
        <AppText variant="caption" tone="secondary" style={{ marginTop: space[2] }}>
          {t("glasses.zonesHint")}
        </AppText>
        {groups === null ? (
          <View style={{ gap: space[2], marginTop: space[3] }}>
            <Skeleton height={18} width="70%" />
            <Skeleton height={18} width="50%" />
          </View>
        ) : null}
        {groups && !hasZones ? (
          <AppText variant="callout" tone="tertiary" style={{ marginTop: space[3] }}>
            {t("glasses.zonesNone")}
          </AppText>
        ) : null}
        {(groups ?? []).map(({ watch, zones }) =>
          zones.length ? (
            <View key={watch.id} style={{ marginTop: space[2] }}>
              {groups.length > 1 ? (
                <AppText variant="label" tone="tertiary" style={{ marginTop: space[2] }}>
                  {watch.name}
                </AppText>
              ) : null}
              {zones.map((z) => (
                <ListRow
                  key={z.id}
                  icon="location-outline"
                  title={z.name}
                  subtitle={t("glasses.zoneSpeak")}
                  chevron={false}
                  accessory={
                    <Toggle
                      label={`${t("glasses.zoneSpeak")}: ${z.name}`}
                      value={!!spoken[z.id]}
                      onValueChange={(on) => toggleZone(z.id, on)}
                    />
                  }
                />
              ))}
            </View>
          ) : null
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  hair: { height: StyleSheet.hairlineWidth, marginVertical: space[2] },
});
