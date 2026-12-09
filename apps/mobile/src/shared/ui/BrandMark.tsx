import { Image, Text, View } from "react-native";
import { usePalette } from "../design-system/theme";
export function BrandMark() {
  const colors = usePalette();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Image
        source={require("../../../assets/icon.png")}
        accessibilityLabel="Shoppy"
        style={{ width: 32, height: 32, borderRadius: 8 }}
      />
      <Text style={{ color: colors.ink, fontSize: 16, fontWeight: "600" }}>
        Shoppy
      </Text>
    </View>
  );
}
