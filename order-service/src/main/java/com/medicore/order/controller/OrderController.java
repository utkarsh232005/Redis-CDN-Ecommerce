package com.medicore.order.controller;

import com.medicore.order.model.Order;
import com.medicore.order.repository.OrderRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/orders")
@CrossOrigin(origins = "*")
public class OrderController {

    @Autowired
    private OrderRepository orderRepository;

    @PostMapping
    public ResponseEntity<Order> createOrder(@RequestBody Order order) {
        order.setStatus("PENDING");
        Order savedOrder = orderRepository.save(order);
        return ResponseEntity.ok(savedOrder);
    }

    @GetMapping("/customer/{username}")
    public ResponseEntity<java.util.List<Order>> getOrdersByCustomer(@PathVariable String username) {
        return ResponseEntity.ok(orderRepository.findByCustomerUsername(username));
    }
}
