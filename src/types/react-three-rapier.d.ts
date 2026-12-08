declare module "@react-three/rapier" {
    import * as React from "react";
    import { ComponentType } from "react";
    
    export interface PhysicsProps {
        children?: React.ReactNode;
        gravity?: [number, number, number];
        paused?: boolean;
        timeStep?: number | "vary";
        colliders?: boolean | "hull" | "trimesh";
        debug?: boolean;
    }

    export const Physics: ComponentType<PhysicsProps>;

    export interface RigidBodyProps extends React.ComponentPropsWithoutRef<"group"> {
        type?: "fixed" | "dynamic" | "kinematicPosition" | "kinematicVelocity";
        colliders?: boolean | "ball" | "cuboid" | "capsule" | "hull" | "trimesh" | false;
        gravityScale?: number;
        linearDamping?: number;
        angularDamping?: number;
        enabledRotations?: [boolean, boolean, boolean];
        enabledTranslations?: [boolean, boolean, boolean];
        friction?: number;
        restitution?: number;
        sensor?: boolean;
    }

    export const RigidBody: ComponentType<RigidBodyProps>;
}
