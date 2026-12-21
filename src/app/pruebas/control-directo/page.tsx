"use client";

import { useState } from "react";

export default function PaginaPruebaControlDirecto() {
  const [nombre, setNombre] = useState("");
  const [contrasena, setContrasena] = useState("");
  const [mostrarContrasena, setMostrarContrasena] = useState(false);
  const [pin, setPin] = useState("");
  const [resultado, setResultado] = useState<string | null>(null);
  const [mensajeChat, setMensajeChat] = useState<string | null>(null);

  const toggleMostrar = () => setMostrarContrasena((ant) => !ant);

  const guardar = () => {
    setResultado("Guardado");
    setNombre("");
    setContrasena("");
    setPin("");
  };

  const enviar = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const val = e.currentTarget.value;
      setMensajeChat("Enviado: " + val);
    }
  };

  return (
    <div>
      <h2 id="titulo-prueba">Control directo - Prueba</h2>

      <div>
        <label htmlFor="campo-nombre">Nombre</label>
        <input
          id="campo-nombre"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder="Tu nombre"
        />
      </div>

      <div>
        <label htmlFor="campo-contrasena">Contraseña</label>
        <input
          id="campo-contrasena"
          type={mostrarContrasena ? "text" : "password"}
          value={contrasena}
          onChange={(e) => setContrasena(e.target.value)}
          placeholder="Tu contraseña"
        />
        <button onClick={toggleMostrar}>
          {mostrarContrasena ? "Ocultar" : "Mostrar contraseña"}
        </button>
      </div>

      <div>
        <label htmlFor="campo-pin">PIN</label>
        <input
          id="campo-pin"
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          placeholder="PIN"
        />
      </div>

      <button onClick={guardar}>Guardar</button>

      <button onClick={guardar}>Enviar</button>

      <textarea
        aria-label="Chat"
        placeholder="Escribe un mensaje (Enter para enviar)"
        onKeyDown={enviar}
        rows={2}
        cols={30}
      />

      <a href="https://astraura.nube" target="_blank" rel="noopener">
        Enlace externo a Astraura
      </a>

      <div style={{ maxHeight: "150px", overflowY: "auto", border: "1px solid", padding: "8px" }}>
        <span>Lista larga de elementos de prueba:</span>
        <ul>
          <li>Elemento 1</li>
          <li>Elemento 2</li>
          <li>Elemento 3</li>
          <li>Elemento 4</li>
          <li>Elemento 5</li>
          <li>Elemento 6</li>
          <li>Elemento 7</li>
          <li>Elemento 8</li>
          <li>Elemento 9</li>
          <li>Elemento 10</li>
          <li>Elemento 11</li>
          <li>Elemento 12</li>
          <li>Elemento 13</li>
          <li>Elemento 14</li>
          <li>Elemento 15</li>
        </ul>
      </div>

      <div>
        <strong>Resultado:</strong> {resultado ?? "---"}
      </div>

      <div>
        <strong>Chat:</strong> {mensajeChat ?? "---"}
      </div>
    </div>
  );
}