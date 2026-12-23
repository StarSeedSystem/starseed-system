"use client";

/** VPN1223B · Sección «VPN» del Centro de Control: el mismo panel que en Señales. Se carga al abrirla. */

import dynamic from "next/dynamic";

const PanelVpn = dynamic(() => import("@/components/connectivity/panel-vpn").then((m) => m.PanelVpn), { ssr: false });

export function VpnTab() {
  return (
    <div className="pt-1" data-testid="seccion-vpn">
      <PanelVpn />
    </div>
  );
}
